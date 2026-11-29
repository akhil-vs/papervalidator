import React from "react";

const HUES = ["#1f3d73", "#0f6b45", "#9a3412", "#5b21b6", "#0f766e", "#9e1b32", "#1d4ed8"];

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const letters = parts.length === 1 ? parts[0].slice(0, 2) : `${parts[0][0]}${parts[parts.length - 1][0]}`;
  return letters.toUpperCase();
}

function hue(name: string): string {
  let hash = 0;
  for (let index = 0; index < name.length; index += 1) hash = (hash + name.charCodeAt(index) * (index + 1)) % HUES.length;
  return HUES[hash] ?? HUES[0];
}

export function Avatar({ name }: { name: string }) {
  return (
    <span className="avatar" style={{ background: hue(name) }} aria-hidden="true">
      {initials(name)}
    </span>
  );
}

export function formatOpened(iso: string | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Europe/London",
  }).format(date);
}
