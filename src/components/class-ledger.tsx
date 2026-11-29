"use client";

import React, { useEffect, useMemo, useState } from "react";
import { formatMarks, scriptStatus, totalAwarded } from "@/src/lib/format";
import type { DeskStudent } from "@/src/lib/types";
import { Avatar } from "./display";
import { Button, EmptyState, TextField } from "./ui";

const PAGE_SIZE = 8;

type Filter = "all" | "validated" | "pending" | "absent" | "notes";

function hasNotes(student: DeskStudent): boolean {
  return Boolean(student.note.trim()) || student.marks.some((mark) => mark.comment.trim());
}

function matches(student: DeskStudent, filter: Filter): boolean {
  if (filter === "validated") return Boolean(student.validatedAt);
  if (filter === "pending") return !student.validatedAt;
  if (filter === "absent") return student.absent;
  if (filter === "notes") return hasNotes(student);
  return true;
}

function notesFor(student: DeskStudent): string {
  const notes = student.marks.map((mark) => mark.comment.trim()).filter(Boolean);
  if (student.note.trim()) notes.push(student.note.trim());
  return notes.length === 0 ? "None" : notes.join(" · ");
}

function badgeClass(status: string): string {
  if (status === "Validated") return "badge badge-ok";
  if (status === "Marked absent") return "badge badge-warn";
  if (status === "Absent, confirmed" || status === "Script in") return "badge badge-info";
  return "badge";
}

export function ClassLedger({
  students,
  selectedId,
  pending,
  onSelect,
  onOpen,
  onReopen,
}: {
  students: DeskStudent[];
  selectedId: string;
  pending: boolean;
  onSelect: (id: string) => void;
  onOpen: (id: string) => void;
  onReopen: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(0);
  const needle = query.trim().toLowerCase();

  useEffect(() => {
    setPage(0);
  }, [filter, query]);

  const counts = useMemo(
    () => ({
      all: students.length,
      validated: students.filter((student) => student.validatedAt).length,
      pending: students.filter((student) => !student.validatedAt).length,
      absent: students.filter((student) => student.absent).length,
      notes: students.filter(hasNotes).length,
    }),
    [students],
  );

  const visible = students.filter((student) => {
    if (!matches(student, filter)) return false;
    if (!needle) return true;
    return student.name.toLowerCase().includes(needle) || student.rollNo.toLowerCase().includes(needle);
  });
  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const start = safePage * PAGE_SIZE;
  const rows = visible.slice(start, start + PAGE_SIZE);

  const filters: { id: Filter; label: string; count: number }[] = [
    { id: "all", label: "All", count: counts.all },
    { id: "validated", label: "Validated", count: counts.validated },
    { id: "pending", label: "Pending", count: counts.pending },
    { id: "absent", label: "Absent", count: counts.absent },
    { id: "notes", label: "With notes", count: counts.notes },
  ];

  return (
    <div className="stack">
      <div className="section-head">
        <div>
          <h2>Class ledger</h2>
          <p className="hint">Upload status, attendance, marks, and notes for every student.</p>
        </div>
      </div>
      <div className="filters" role="toolbar" aria-label="Filter students">
        {filters.map((item) => (
          <Button
            key={item.id}
            size="small"
            variant="secondary"
            aria-pressed={filter === item.id}
            onClick={() => setFilter(item.id)}
          >
            {item.label} ({item.count})
          </Button>
        ))}
      </div>
      <TextField id="ledger-search" label="Search students" value={query} onChange={setQuery} autoComplete="off" />
      {students.length === 0 ? <EmptyState title="No students on this paper">Add a class list when you create the paper.</EmptyState> : null}
      {students.length > 0 && visible.length === 0 ? (
        <EmptyState title="No students in this view">Try another name, admission number, or filter.</EmptyState>
      ) : null}
      {rows.length > 0 ? (
        <>
          <div className="table-wrap">
            <table className="ledger">
              <caption className="sr-only">Students on this paper</caption>
              <thead>
                <tr>
                  <th scope="col">Sl no</th>
                  <th scope="col">Admission number</th>
                  <th scope="col">Student</th>
                  <th scope="col">Script</th>
                  <th scope="col">Pages</th>
                  <th scope="col">Attendance</th>
                  <th scope="col">Total</th>
                  <th scope="col">Notes</th>
                  <th scope="col">Status</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((student, index) => {
                  const status = scriptStatus(student);
                  const total = student.absent ? null : totalAwarded(student.marks);
                  const notes = notesFor(student);
                  const selected = student.id === selectedId;
                  return (
                    <tr key={student.id} className={selected ? "is-selected" : undefined}>
                      <td className="nowrap">{start + index + 1}</td>
                      <td className="nowrap">{student.rollNo}</td>
                      <td>
                        <span className="person">
                          <Avatar name={student.name} />
                          <button type="button" className="linkish" aria-pressed={selected} onClick={() => onSelect(student.id)}>
                            {student.name}
                          </button>
                        </span>
                      </td>
                      <td>{student.pages.length > 0 ? "Uploaded" : "No script"}</td>
                      <td className="nowrap">{student.pages.length}</td>
                      <td>{student.absent ? "Absent" : "Present"}</td>
                      <td className={student.absent ? "mark-absent" : total === 0 ? "mark-zero" : undefined}>
                        {student.absent ? "Absent" : total == null ? "—" : formatMarks(total)}
                      </td>
                      <td>
                        <span className={notes === "None" ? "muted clamp" : "clamp"} title={notes}>
                          {notes}
                        </span>
                      </td>
                      <td>
                        <span className={badgeClass(status)}>{status}</span>
                      </td>
                      <td>
                        <div className="row-actions">
                          <Button size="small" onClick={() => onOpen(student.id)}>
                            Mark {student.name}
                          </Button>
                          {student.validatedAt ? (
                            <Button size="small" variant="secondary" disabled={pending} onClick={() => onReopen(student.id)}>
                              Reopen {student.name}
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="pager">
            <p className="hint">
              Showing {start + 1}–{start + rows.length} of {visible.length}
            </p>
            <div className="actions">
              <Button size="small" variant="secondary" onClick={() => setPage(safePage - 1)} disabled={safePage === 0}>
                Previous
              </Button>
              <span className="hint">
                Page {safePage + 1} of {pageCount}
              </span>
              <Button size="small" variant="secondary" onClick={() => setPage(safePage + 1)} disabled={safePage >= pageCount - 1}>
                Next
              </Button>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
