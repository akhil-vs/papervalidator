"use client";

import React, { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ClassLedger } from "./class-ledger";
import { formatOpened } from "./display";
import { MarkForm } from "./mark-form";
import { ScriptPanel, type ScriptPage } from "./script-panel";
import { StudentRail } from "./student-rail";
import { Banner, Button, ConfirmDialog, CopyField, LoadingBlock } from "./ui";
import { apiBlob, apiJson, downloadBlob } from "@/src/lib/browser";
import { markPayload, validateMarkDraft, type MarkDraft } from "@/src/lib/drafts";
import { classSummary, fileSlug, formatCode, formatMarks, sumCents, totalAwarded } from "@/src/lib/format";
import { clearActiveKey, forgetDesk, readActiveKey, replaceDeskKey, writeActiveKey } from "@/src/lib/storage";
import { extractTeacherKey } from "@/src/lib/tokens";
import type { DeskPayload, DeskStudent } from "@/src/lib/types";

type View = "class" | "mark";

function draftFrom(student: DeskStudent): MarkDraft {
  return {
    absent: student.absent,
    note: student.note,
    marks: student.marks.map((mark) => ({
      questionId: mark.questionId,
      awarded: mark.awarded == null ? "" : String(mark.awarded),
      comment: mark.comment,
    })),
  };
}

function fileMark(student: DeskStudent): string {
  if (student.absent) return "Absent";
  return formatMarks(totalAwarded(student.marks) ?? 0);
}

export function DeskApp() {
  const router = useRouter();
  const [phase, setPhase] = useState<"boot" | "needs-key" | "loading" | "ready" | "error">("boot");
  const [key, setKey] = useState("");
  const [desk, setDesk] = useState<DeskPayload | null>(null);
  const [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [draft, setDraft] = useState<MarkDraft | null>(null);
  const [savedDraft, setSavedDraft] = useState("");
  const [view, setView] = useState<View>("class");
  const [pending, setPending] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [savedMessage, setSavedMessage] = useState("");
  const [pages, setPages] = useState<ScriptPage[]>([]);
  const [pagesState, setPagesState] = useState<"loading" | "empty" | "error" | "ready">("empty");
  const [pageError, setPageError] = useState("");
  const [leaveTarget, setLeaveTarget] = useState<string | null>(null);
  const [leaveView, setLeaveView] = useState<View>("mark");
  const [linkValue, setLinkValue] = useState("");
  const [linkError, setLinkError] = useState("");
  const [rotatedKey, setRotatedKey] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    const fromHash = extractTeacherKey(window.location.hash ? decodeURIComponent(window.location.hash.slice(1)) : "");
    const next = fromHash || readActiveKey();
    if (fromHash) {
      writeActiveKey(fromHash);
      window.history.replaceState(null, "", "/desk");
    }
    if (!next) {
      setPhase("needs-key");
      return;
    }
    setKey(next);
  }, []);

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    setPhase("loading");
    setError("");
    apiJson<DeskPayload>("/api/desk", { headers: { "x-teacher-key": key } })
      .then((payload) => {
        if (cancelled) return;
        setDesk(payload);
        setSelectedId(payload.students[0]?.id || "");
        setPhase("ready");
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        clearActiveKey();
        setError(reason instanceof Error ? reason.message : "The desk could not be opened.");
        setPhase("error");
      });
    return () => {
      cancelled = true;
    };
  }, [key]);

  const student = desk?.students.find((item) => item.id === selectedId) ?? null;

  const shownStudent = useRef("");
  useEffect(() => {
    if (!desk || shownStudent.current === selectedId) return;
    shownStudent.current = selectedId;
    const current = desk.students.find((item) => item.id === selectedId);
    if (!current) {
      setDraft(null);
      setSavedDraft("");
      return;
    }
    const next = draftFrom(current);
    setDraft(next);
    setSavedDraft(JSON.stringify(next));
    setFormError("");
    setSavedMessage("");
  }, [desk, selectedId]);

  const pageSignature = student?.pages.map((page) => page.id).join(",") ?? "";

  useEffect(() => {
    if (!student || !key) return;
    let cancelled = false;
    const urls: string[] = [];
    const currentPages = student.pages;
    setPages([]);
    setPagesState(currentPages.length === 0 ? "empty" : "loading");
    setPageError("");
    if (currentPages.length === 0) return;
    void (async () => {
      try {
        const next: ScriptPage[] = [];
        for (const page of currentPages) {
          const file = await apiBlob(`/api/pages/${page.id}`, { headers: { "x-teacher-key": key } });
          if (cancelled) return;
          const url = URL.createObjectURL(file.blob);
          urls.push(url);
          next.push({ id: page.id, filename: page.filename, mime: page.mime, url });
        }
        if (!cancelled) {
          setPages(next);
          setPagesState("ready");
        }
      } catch (reason) {
        if (!cancelled) {
          setPages([]);
          setPagesState("error");
          setPageError(reason instanceof Error ? reason.message : "The script could not be loaded.");
        }
      }
    })();
    return () => {
      cancelled = true;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [pageSignature, key, student?.id]);

  const summary = useMemo(() => (desk ? classSummary(desk.students, desk.questions) : null), [desk]);
  const dirty = draft ? JSON.stringify(draft) !== savedDraft : false;
  const origin = typeof window === "undefined" ? "" : window.location.origin;

  function choose(id: string, nextView: View) {
    if (id === selectedId) {
      setView(nextView);
      return;
    }
    if (dirty) {
      setLeaveTarget(id);
      setLeaveView(nextView);
      return;
    }
    setSelectedId(id);
    setView(nextView);
  }

  async function persist(studentId: string, next: MarkDraft, intent: "save" | "validate" | "reopen") {
    if (!desk) return;
    const problems = validateMarkDraft(next, desk.questions, intent);
    if (Object.keys(problems).length > 0) return;
    setPending(true);
    setFormError("");
    setNotice("");
    setSavedMessage("");
    try {
      const payload = await apiJson<DeskPayload>(`/api/students/${studentId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json", "x-teacher-key": key },
        body: JSON.stringify(markPayload(next, intent)),
      });
      setDesk(payload);
      if (studentId === selectedId) {
        const updated = payload.students.find((item) => item.id === studentId);
        if (updated) {
          const fresh = draftFrom(updated);
          setDraft(fresh);
          setSavedDraft(JSON.stringify(fresh));
        }
      }
      const name = desk.students.find((item) => item.id === studentId)?.name ?? "Student";
      const message = intent === "validate" ? `Validated ${name}.` : intent === "reopen" ? `Reopened ${name}.` : `Saved ${name}.`;
      if (view === "class") setNotice(message);
      else setSavedMessage(message);
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : "The marks could not be saved.");
    } finally {
      setPending(false);
    }
  }

  function reopen(id: string) {
    if (!desk) return;
    const target = desk.students.find((item) => item.id === id);
    if (!target) return;
    void persist(id, draftFrom(target), "reopen");
  }

  async function rotate() {
    setFormError("");
    setPending(true);
    try {
      const payload = await apiJson<{ teacherKey: string }>("/api/desk/rotate", {
        method: "POST",
        headers: { "x-teacher-key": key },
      });
      replaceDeskKey(key, payload.teacherKey);
      setKey(payload.teacherKey);
      setRotatedKey(payload.teacherKey);
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : "The teacher link could not be replaced.");
    } finally {
      setPending(false);
    }
  }

  async function removeExam() {
    setConfirmDelete(false);
    setPending(true);
    try {
      await apiJson("/api/desk", { method: "DELETE", headers: { "x-teacher-key": key } });
      forgetDesk(key);
      router.push("/");
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : "The paper could not be deleted.");
      setPending(false);
    }
  }

  async function download() {
    setDownloading(true);
    setFormError("");
    try {
      const file = await apiBlob("/api/desk/marklist", { headers: { "x-teacher-key": key } });
      downloadBlob(file.blob, file.filename);
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : "The mark list could not be downloaded.");
    } finally {
      setDownloading(false);
    }
  }

  function openPasted(event: FormEvent) {
    event.preventDefault();
    const next = extractTeacherKey(linkValue);
    if (!next) {
      setLinkError("Paste the teacher link or the private key.");
      return;
    }
    setLinkError("");
    writeActiveKey(next);
    setKey(next);
  }

  if (phase === "boot" || phase === "loading") {
    return (
      <div className="page">
        <LoadingBlock label="Opening the desk…" />
      </div>
    );
  }

  if (phase !== "ready" || !desk || !summary) {
    return (
      <div className="page">
        <header className="page-head">
          <div>
            <p className="eyebrow">Teacher</p>
            <h1>Marking desk</h1>
            <p className="lede">Paste the teacher link from the paper you created.</p>
          </div>
        </header>
        {error ? <Banner tone="error">{error}</Banner> : null}
        <form className="card" onSubmit={openPasted}>
          <h2>Open a teacher link</h2>
          {linkError ? <Banner tone="error">{linkError}</Banner> : null}
          <label htmlFor="desk-link">Teacher link</label>
          <input id="desk-link" value={linkValue} onChange={(event) => setLinkValue(event.target.value)} autoComplete="off" spellCheck={false} />
          <div className="actions">
            <Button type="submit">Open desk</Button>
          </div>
        </form>
      </div>
    );
  }

  const classLink = `${origin}/s/${desk.exam.studentToken}`;
  const personalLink = student ? `${classLink}#${student.uploadCode}` : "";
  const whatsApp = student
    ? `https://wa.me/?text=${encodeURIComponent(`Please upload your ${desk.exam.subject} script for ${desk.exam.className}: ${personalLink}`)}`
    : "";
  const filename = `${fileSlug([desk.exam.subject, desk.exam.className])}.xlsx`;
  const maxTotal = sumCents(desk.questions.map((question) => question.maxMarks));
  const validatedShare = summary.students === 0 ? 0 : Math.round((summary.validated / summary.students) * 100);
  const studentIndex = desk.students.findIndex((item) => item.id === selectedId);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="crumbs">
            {desk.exam.className} · {desk.exam.subject}
          </p>
          <h1>{desk.exam.title}</h1>
          <ul className="meta">
            <li>Teacher {desk.exam.teacherName}</li>
            <li>{summary.students} students</li>
            <li>{summary.scriptsIn} scripts in</li>
            {formatOpened(desk.exam.createdAt) ? <li>Opened {formatOpened(desk.exam.createdAt)}</li> : null}
          </ul>
        </div>
        <div className="view-switch" role="tablist" aria-label="Desk views">
          <button type="button" role="tab" aria-selected={view === "class"} onClick={() => setView("class")}>
            Class
          </button>
          <button type="button" role="tab" aria-selected={view === "mark"} onClick={() => setView("mark")}>
            Marking
          </button>
        </div>
      </header>

      {view === "class" ? (
        <div className="stack">
          {formError ? <Banner tone="error">{formError}</Banner> : null}
          {notice ? <Banner tone="success">{notice}</Banner> : null}
          <section className="card">
            <div className="progress-block">
              <div className="progress-row">
                <span>Validated</span>
                <span>
                  {summary.validated} / {summary.students}
                </span>
              </div>
              <div
                className="progress"
                role="progressbar"
                aria-valuenow={summary.validated}
                aria-valuemin={0}
                aria-valuemax={summary.students}
                aria-label="Validated scripts"
              >
                <span style={{ width: `${validatedShare}%` }} />
              </div>
            </div>
            <ul className="stats" aria-label="Class summary">
              <li>
                <span>Students</span>
                <strong>{summary.students}</strong>
              </li>
              <li>
                <span>Scripts in</span>
                <strong>{summary.scriptsIn}</strong>
              </li>
              <li>
                <span>Validated</span>
                <strong>{summary.validated}</strong>
              </li>
              <li>
                <span>Absent</span>
                <strong>{summary.absent}</strong>
              </li>
              <li>
                <span>Average of validated papers</span>
                <strong>{summary.average == null ? "—" : formatMarks(summary.average)}</strong>
              </li>
            </ul>
            <div className="actions">
              <Button onClick={() => void download()} pending={downloading}>
                {downloading ? "Preparing mark list…" : "Download mark list"}
              </Button>
              {student ? (
                <a className="button button-secondary" href={`/desk/print?student=${student.id}`}>
                  Print sheet
                </a>
              ) : null}
              <Button variant="secondary" onClick={() => void rotate()} pending={pending}>
                Replace teacher link
              </Button>
              <Button variant="danger" onClick={() => setConfirmDelete(true)} pending={pending}>
                Delete paper
              </Button>
            </div>
            {rotatedKey ? (
              <>
                <Banner tone="info">The previous teacher link no longer works. Copy the new one before you leave this page.</Banner>
                <CopyField label="New teacher link" value={`${origin}/desk#${rotatedKey}`} />
              </>
            ) : null}
            <p className="hint">The mark list uses Absent, or the total entered so far. A present paper with no marks counts as 0. File name: {filename}.</p>
          </section>

          <div className="duo">
            <section className="card">
              <h2>Student upload link</h2>
              <p className="hint">One link for the class. Each student still enters their own upload code. No account is required.</p>
              <CopyField label="Class upload link" value={classLink} />
              {student ? (
                <>
                  <p>
                    <strong>
                      {student.name} · {student.rollNo}
                    </strong>
                  </p>
                  <p>Code {formatCode(student.uploadCode)}</p>
                  <CopyField label={`Link for ${student.name}`} value={personalLink} />
                  <a className="button button-whatsapp" href={whatsApp} target="_blank" rel="noopener noreferrer">
                    WhatsApp {student.name}
                  </a>
                </>
              ) : (
                <p>Select a student to copy their code.</p>
              )}
            </section>
            <section className="card">
              <div className="section-head">
                <h2>Questions</h2>
                <p className="hint">
                  {desk.questions.length} questions · {formatMarks(maxTotal)} marks
                </p>
              </div>
              <ul className="rubric">
                {desk.questions.map((question) => (
                  <li key={question.id}>
                    <span>{question.label}</span>
                    <strong>{formatMarks(question.maxMarks)}</strong>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <section className="card">
            <ClassLedger
              students={desk.students}
              selectedId={selectedId}
              pending={pending}
              onSelect={(id) => choose(id, "class")}
              onOpen={(id) => choose(id, "mark")}
              onReopen={reopen}
            />
          </section>

          <section className="card">
            <div className="section-head">
              <div>
                <h2>Mark list preview</h2>
                <p className="hint">
                  The spreadsheet has four columns: SlNo, AdmNo, Name, and Marks. Sheet name:{" "}
                  {desk.exam.subject.replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 31) || "Marks"}.
                </p>
              </div>
              <Button variant="secondary" onClick={() => void download()} pending={downloading}>
                {downloading ? "Preparing mark list…" : "Download mark list"}
              </Button>
            </div>
            <p className="hint">Absent stays Absent. A present student with no marks is written as 0.</p>
            <div className="table-wrap preview-scroll">
              <table className="preview">
                <caption className="sr-only">Mark list download</caption>
                <thead>
                  <tr>
                    <th scope="col">SlNo</th>
                    <th scope="col">AdmNo</th>
                    <th scope="col">Name</th>
                    <th scope="col">Marks</th>
                  </tr>
                </thead>
                <tbody>
                  {desk.students.map((item, index) => {
                    const marks = fileMark(item);
                    return (
                      <tr key={item.id}>
                        <td>{index + 1}</td>
                        <td>{item.rollNo}</td>
                        <td>{item.name}</td>
                        <td className={marks === "Absent" ? "mark-absent" : undefined}>{marks}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : (
        <div className="stack">
          <div className="actions no-print">
            <Button variant="secondary" onClick={() => setView("class")}>
              Back to class
            </Button>
            <Button variant="secondary" onClick={() => studentIndex > 0 && choose(desk.students[studentIndex - 1].id, "mark")} disabled={studentIndex <= 0}>
              Previous student
            </Button>
            <Button
              variant="secondary"
              onClick={() => studentIndex >= 0 && studentIndex < desk.students.length - 1 && choose(desk.students[studentIndex + 1].id, "mark")}
              disabled={studentIndex < 0 || studentIndex >= desk.students.length - 1}
            >
              Next student
            </Button>
            {student ? (
              <a className="button button-secondary" href={`/desk/print?student=${student.id}`}>
                Print sheet
              </a>
            ) : null}
          </div>
          <div className="mark-board">
            <section className="card rail-card" aria-label="Students">
              <StudentRail students={desk.students} selectedId={selectedId} onSelect={(id) => choose(id, "mark")} />
            </section>
            <section className="card script-card" aria-label="Script">
              <ScriptPanel state={pagesState} pages={pages} error={pageError} />
            </section>
            <section className="card marks-card" aria-label="Marks">
              {student && draft ? (
                <MarkForm
                  studentName={student.name}
                  questions={desk.questions}
                  draft={draft}
                  onChange={setDraft}
                  validated={Boolean(student.validatedAt)}
                  pending={pending}
                  formError={formError}
                  savedMessage={savedMessage}
                  onSubmit={(next, intent) => void persist(student.id, next, intent)}
                  onReopen={() => void persist(student.id, draft, "reopen")}
                />
              ) : (
                <p>Select a student to enter marks.</p>
              )}
            </section>
          </div>
        </div>
      )}

      {leaveTarget ? (
        <ConfirmDialog
          title="Leave this student without saving?"
          copy="The marks you typed for this student have not been saved."
          confirmLabel="Discard changes"
          cancelLabel="Keep editing"
          onConfirm={() => {
            setSelectedId(leaveTarget);
            setView(leaveView);
            setLeaveTarget(null);
          }}
          onCancel={() => setLeaveTarget(null)}
        />
      ) : null}
      {confirmDelete ? (
        <ConfirmDialog
          title="Delete this paper?"
          copy="The class, scripts, and marks are removed. This cannot be undone."
          confirmLabel="Delete paper"
          cancelLabel="Keep paper"
          onConfirm={() => void removeExam()}
          onCancel={() => setConfirmDelete(false)}
        />
      ) : null}
    </div>
  );
}
