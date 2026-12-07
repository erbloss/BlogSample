// Ask before submitting any form marked with data-confirm (e.g. deleting a post)
document.addEventListener("submit", (event) => {
    const message = event.target.dataset.confirm;
    if (message && !window.confirm(message)) {
        event.preventDefault();
    }
});

// Re-run the search as soon as the sort order changes
document.addEventListener("change", (event) => {
    if (event.target.matches("select[data-autosubmit]")) {
        event.target.form.requestSubmit();
    }
});

// SUGGESTED TAGS -----------------------------------------------------
// Clicking a suggestion adds it to the comma-separated tags field, or removes it if it's there
document.querySelectorAll("[data-tag-suggestions]").forEach((box) => {
    const input = box.closest(".field").querySelector("input");
    const buttons = box.querySelectorAll("[data-tag]");
    const key = (text) => text.trim().toLowerCase();
    const currentTags = () => input.value.split(",").map((t) => t.trim()).filter(Boolean);

    const max = Number(box.dataset.max);

    function sync() {
        const chosen = [...new Set(currentTags().map(key))];
        const full = chosen.length >= max;
        buttons.forEach((btn) => {
            const on = chosen.includes(key(btn.dataset.tag));
            btn.setAttribute("aria-pressed", String(on));
            btn.querySelector("span").textContent = on ? "✓" : "+";
            // At the limit, chosen tags can still be removed but no more can be added
            btn.disabled = full && !on;
            btn.title = btn.disabled ? `A post can have up to ${max} tags` : "";
        });
    }

    buttons.forEach((btn) => {
        btn.addEventListener("click", () => {
            const tags = currentTags();
            const index = tags.findIndex((t) => key(t) === key(btn.dataset.tag));
            if (index >= 0) tags.splice(index, 1);
            else tags.push(btn.dataset.tag);
            input.value = tags.join(", ");
            sync();
        });
    });

    input.addEventListener("input", sync);
    box.hidden = false; // only shown when this script runs
    sync();
});

// DAILY WRITING PROMPT -----------------------------------------------
document.querySelectorAll("[data-daily-prompt]").forEach(async (card) => {
    const textEl = card.querySelector("[data-prompt-text]");
    const sourceEl = card.querySelector("[data-prompt-source]");
    const useButton = card.querySelector("[data-use-prompt]");
    const body = document.getElementById("postBody");
    useButton.hidden = false;

    // "Write about this" starts the post with the prompt (only if nothing's written yet)
    useButton.addEventListener("click", () => {
        if (!body) return;
        if (!body.value.trim()) {
            body.value = `Today's prompt: ${textEl.textContent.trim()}\n\n`;
        }
        body.focus();
        body.setSelectionRange(body.value.length, body.value.length);
        body.scrollIntoView({ behavior: "smooth", block: "center" });
    });

    if (!card.hasAttribute("data-pending")) return;

    // Claude is still writing today's prompt: wait for it
    try {
        const response = await fetch("/api/daily-prompt");
        if (!response.ok) throw new Error(response.statusText);
        const prompt = await response.json();
        textEl.textContent = prompt.text;
        sourceEl.textContent = prompt.source === "claude" ? "Written by Claude" : "From the prompt library";
        useButton.disabled = false;
    } catch {
        textEl.textContent = "Today's prompt couldn't be loaded. Try refreshing the page.";
    } finally {
        card.removeAttribute("aria-busy");
        card.removeAttribute("data-pending");
    }
});

// IMAGE PICKER -------------------------------------------------------
// Shows previews of chosen images and warns early about too many or too-large files
document.querySelectorAll("[data-image-input]").forEach((input) => {
    const form = input.form;
    const preview = form.querySelector("[data-image-preview]");
    const status = form.querySelector("[data-image-status]");
    const removeBoxes = form.querySelectorAll("[data-remove-image]");
    const max = Number(input.dataset.max);
    const maxBytes = Number(input.dataset.maxMb) * 1024 * 1024;
    let objectUrls = [];

    const keptCount = () =>
        Number(input.dataset.existing) - [...removeBoxes].filter((box) => box.checked).length;

    function problem() {
        const files = [...input.files];
        const room = max - keptCount();
        if (files.length > room) {
            return room === 0
                ? `This post already has ${max} images. Remove one to add another.`
                : `You can add ${room} more ${room === 1 ? "image" : "images"}. You chose ${files.length}.`;
        }
        const tooBig = files.find((f) => f.size > maxBytes);
        if (tooBig) return `“${tooBig.name}” is larger than ${input.dataset.maxMb} MB.`;
        return "";
    }

    function update() {
        objectUrls.forEach(URL.revokeObjectURL);
        objectUrls = [];
        preview.replaceChildren();

        [...input.files].forEach((file) => {
            const url = URL.createObjectURL(file);
            objectUrls.push(url);
            const item = document.createElement("li");
            item.className = "image-tile";
            const img = document.createElement("img");
            img.src = url;
            img.alt = `Preview of ${file.name}`;
            item.append(img);
            preview.append(item);
        });

        const message = problem();
        input.setCustomValidity(message);
        const count = input.files.length;
        status.textContent = message || (count ? `${count} ${count === 1 ? "image" : "images"} selected.` : "");
        status.classList.toggle("field-error", Boolean(message));
    }

    input.addEventListener("change", update);
    removeBoxes.forEach((box) => box.addEventListener("change", () => {
        box.closest(".image-tile").classList.toggle("is-removing", box.checked);
        update();
    }));
    removeBoxes.forEach((box) => box.closest(".image-tile").classList.toggle("is-removing", box.checked));

    // The form skips the browser's own checks (novalidate), so stop here if the images won't fit
    form.addEventListener("submit", (event) => {
        if (problem()) {
            event.preventDefault();
            update();
            input.focus();
        }
    });
});
