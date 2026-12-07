// Small helpers used by the views (registered on app.locals in index.js)

const WORDS_PER_MINUTE = 200;

export function escapeHtml(text) {
    return String(text)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

// Turn plain post text into safe HTML: escaped, with clickable links,
// paragraphs on blank lines and line breaks on single newlines.
export function formatBody(text) {
    const urlPattern = /\bhttps?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]/g;

    return String(text)
        .trim()
        .split(/\n\s*\n/)
        .map((paragraph) => {
            const html = escapeHtml(paragraph)
                .replace(urlPattern, (url) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`)
                .replace(/\n/g, "<br>");
            return `<p>${html}</p>`;
        })
        .join("\n");
}

// First ~maxLength characters, cut at a word boundary
export function excerpt(text, maxLength = 150) {
    const clean = String(text).replace(/\s+/g, " ").trim();
    if (clean.length <= maxLength) return clean;
    const cut = clean.slice(0, maxLength);
    const lastSpace = cut.lastIndexOf(" ");
    return `${cut.slice(0, lastSpace > 0 ? lastSpace : maxLength).replace(/[.,;:!?-]+$/, "")}…`;
}

export function readingTime(text) {
    const words = String(text).trim().split(/\s+/).filter(Boolean).length;
    return `${Math.max(1, Math.ceil(words / WORDS_PER_MINUTE))} min read`;
}

export function formatDate(date) {
    return new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

// Only show "Updated" when a post changed after it was first published
export function wasEdited(post) {
    return new Date(post.updated_at) - new Date(post.created_at) > 60 * 1000;
}

export function slugify(text) {
    return String(text)
        .normalize("NFD")                 // "é" -> "e" + accent mark
        .replace(/[̀-ͯ]/g, "")  // drop the accent marks
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 40);
}

export const MAX_TAGS = 5;

// "Recipes, baking ,  recipes" -> [{ name: "Recipes", slug: "recipes" }, { name: "baking", slug: "baking" }]
// Repeats are merged. The form checks the count first, so maxTags is only a safety net.
export function parseTags(input, maxTags = MAX_TAGS) {
    const seen = new Set();
    const tags = [];
    for (const raw of String(input || "").split(",")) {
        const name = raw.replace(/\s+/g, " ").trim().slice(0, 40);
        const slug = slugify(name);
        if (!slug || seen.has(slug)) continue;
        seen.add(slug);
        tags.push({ name, slug });
        if (tags.length === maxTags) break;
    }
    return tags;
}
