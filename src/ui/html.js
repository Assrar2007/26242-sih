// Small, DOM-free rendering helpers shared by every view.

export function esc(value = "") {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

export function badge(text, tone = "neutral") {
  return `<span class="badge badge-${tone}">${esc(text)}</span>`;
}

export function formatDate(value) {
  if (!value) return "Not recorded";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not recorded";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

export function plural(count, one, many = `${one}s`) {
  return `${count} ${count === 1 ? one : many}`;
}

export function notice(tone, title, body, extra = "") {
  return `<div class="notice notice-${tone}" role="note"><div><strong>${esc(title)}</strong><p>${body}</p></div>${extra}</div>`;
}

export function caseHref(caseId, step) {
  return `#/case/${encodeURIComponent(caseId)}/${step}`;
}

export function emptyState(title, body, actions = "") {
  return `<section class="empty"><h2>${esc(title)}</h2><p>${esc(body)}</p><div class="button-row">${actions}</div></section>`;
}
