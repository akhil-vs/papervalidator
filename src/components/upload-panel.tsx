"use client";

import React, { useState, type FormEvent } from "react";
import { LIMITS } from "@/src/lib/limits";
import { Avatar } from "./display";
import { Banner, Button, EmptyState, LoadingBlock } from "./ui";
import type { ScriptPage } from "./script-panel";

const PAGE_PATTERN = /\.(jpe?g|png|webp|pdf)$/i;

function rejectFiles(files: File[]): string {
  if (files.length === 0) return "Choose at least one page.";
  if (files.length > LIMITS.maxPagesPerStudent) return `A script can have at most ${LIMITS.maxPagesPerStudent} pages.`;
  for (const file of files) {
    if (file.size > LIMITS.maxFileBytes) return "Each page must be 6 MB or smaller.";
    if (!PAGE_PATTERN.test(file.name)) return "Save the page as a JPG, PNG, WEBP, or PDF.";
  }
  return "";
}

export function UploadPanel({
  student,
  pages,
  pagesState,
  pageError,
  pending,
  formError,
  locked = false,
  onUpload,
  onSignOut,
}: {
  student: { rollNo: string; name: string };
  pages: ScriptPage[];
  pagesState: "loading" | "empty" | "error" | "ready";
  pageError?: string;
  pending: boolean;
  formError?: string;
  locked?: boolean;
  onUpload: (files: File[], replace: boolean) => void;
  onSignOut: () => void;
}) {
  const [error, setError] = useState("");
  const [replace, setReplace] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem("page");
    const list = input instanceof HTMLInputElement ? input.files : null;
    const selected = list ? [...list].filter((file) => file.size > 0) : [];
    const problem = rejectFiles(selected);
    if (problem) {
      setError(problem);
      return;
    }
    setError("");
    onUpload(selected, replace);
  }

  function dropFiles(list: FileList | null) {
    const selected = list ? [...list].filter((file) => file.size > 0) : [];
    const problem = rejectFiles(selected);
    if (problem) {
      setError(problem);
      return;
    }
    setError("");
    onUpload(selected, replace);
  }

  return (
    <section className="card">
      <div className="identity">
        <Avatar name={student.name} />
        <div>
          <h2>
            Uploading as {student.rollNo} · {student.name}
          </h2>
          <p className="hint">{pagesState === "loading" ? "Loading pages…" : `${pages.length} uploaded`}</p>
        </div>
      </div>
      <div className="actions">
        <Button variant="quiet" onClick={onSignOut}>
          Not you?
        </Button>
      </div>
      {locked ? <Banner tone="info">This script is locked. It has been validated, so the pages can no longer be changed.</Banner> : null}
      {formError ? <Banner tone="error">{formError}</Banner> : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
      {locked ? null : (
        <form onSubmit={submit} noValidate>
          <div className="field">
            <label htmlFor="script-pages">Pages</label>
            <div
              className={dragOver ? "dropzone is-dragover" : "dropzone"}
              onDragOver={(event) => {
                event.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragOver(false);
                dropFiles(event.dataTransfer.files);
              }}
            >
              <strong>Drop scanned pages or choose files</strong>
              <p id="script-pages-hint" className="hint">
                JPG, PNG, WEBP, or PDF. Up to {LIMITS.maxPagesPerStudent} pages, 6 MB each. iPhone HEIC photos need to be saved as JPG.
              </p>
              <input
                id="script-pages"
                name="page"
                className="dropzone-input"
                type="file"
                accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                multiple
                aria-describedby="script-pages-hint"
              />
            </div>
          </div>
          <div className="check">
            <input id="replace-pages" type="checkbox" checked={replace} onChange={(event) => setReplace(event.target.checked)} />
            <label htmlFor="replace-pages">Replace the pages already uploaded</label>
          </div>
          <p className="hint">Pages stay in the order you upload them. Tick replace to remove the pages already there before this batch is added.</p>
          <Button type="submit" pending={pending}>
            {pending ? "Uploading…" : "Upload pages"}
          </Button>
        </form>
      )}
      <h3>Uploaded pages</h3>
      {pagesState === "loading" ? <LoadingBlock label="Loading uploaded pages…" /> : null}
      {pagesState === "error" ? <Banner tone="error">{pageError || "The uploaded pages could not be loaded."}</Banner> : null}
      {pagesState === "empty" || (pagesState === "ready" && pages.length === 0) ? (
        <EmptyState title="No pages yet">Upload a photo or scan of each answer sheet.</EmptyState>
      ) : null}
      {pagesState === "ready" && pages.length > 0 ? (
        <ul className="page-grid">
          {pages.map((page, index) => (
            <li className="thumb" key={page.id}>
              {page.mime === "application/pdf" ? (
                <div className="thumb-file">PDF</div>
              ) : (
                <img src={page.url} alt={`${page.filename}, page ${index + 1}`} />
              )}
              <div>
                <p>
                  Page {index + 1}
                </p>
                <p className="hint">{page.filename}</p>
                {page.mime === "application/pdf" ? <a href={page.url}>Open PDF</a> : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
