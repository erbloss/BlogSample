import express from "express";
import bodyParser from "body-parser";
import * as format from "./lib/format.js";
import {
    SORT_OPTIONS, listPosts, countPosts, getPost, getNeighbors,
    createPost, updatePost, deletePost, getTag, listTags
} from "./lib/posts.js";
import { handleUpload, removeImageFiles, MAX_IMAGES, MAX_IMAGE_MB } from "./lib/uploads.js";
import { peekDailyPrompt, getDailyPrompt } from "./lib/dailyPrompt.js";

const app = express();
const port = process.env.PORT || 3000;

// Site-wide values and helpers available in every view
app.locals.siteName = "My Blog";
app.locals.sortOptions = SORT_OPTIONS;
app.locals.recommendedTags = ["Travel", "Recipes", "Art", "Literature", "Education", "Family"];
app.locals.maxImages = MAX_IMAGES;
app.locals.maxImageMb = MAX_IMAGE_MB;
Object.assign(app.locals, format);

app.use(express.static("public"));
app.use(bodyParser.urlencoded({ extended: true }));

// Messages shown after an action redirects (e.g. /posts/3?notice=updated)
const NOTICES = {
    published: "Your post was published.",
    updated: "Your changes were saved.",
    deleted: "The post was deleted."
};

app.use((req, res, next) => {
    res.locals.currentPath = req.path;
    res.locals.notice = NOTICES[req.query.notice] || null;
    next();
});

// HELPERS ----------------------------------------------------------

// Query values can arrive as arrays (?q=a&q=b); keep only plain strings
function queryString(value) {
    return typeof value === "string" ? value.trim() : "";
}

function parsePage(value) {
    const page = Number.parseInt(queryString(value), 10);
    return Number.isInteger(page) && page > 0 ? page : 1;
}

// Valid post ids are positive whole numbers that fit in a PostgreSQL integer
function parseId(value) {
    if (!/^\d{1,10}$/.test(value)) return null;
    const id = Number(value);
    return id > 0 && id <= 2147483647 ? id : null;
}

// "example.com/page" -> "https://example.com/page"; null if it isn't a usable web address
function normalizeLink(input) {
    const text = input.includes("://") ? input : `https://${input}`;
    try {
        const url = new URL(text);
        const isWeb = url.protocol === "https:" || url.protocol === "http:";
        return isWeb && url.hostname.includes(".") && text.length <= 2048 ? url.href : null;
    } catch {
        return null;
    }
}

// Form fields can arrive as one string or a list
function asList(value) {
    return [].concat(value ?? []).map(String);
}

function validatePost(req) {
    const body = req.body;
    const values = {
        title: String(body.postTitle || "").trim(),
        body: String(body.postBody || "").trim(),
        tags: String(body.postTags || "").trim(),
        linkUrl: String(body.postLink || "").trim(),
        removeImageIds: asList(body.removeImages).map(Number).filter(Number.isInteger)
    };
    const errors = {};
    if (!values.title) errors.title = "Please add a title.";
    else if (values.title.length > 120) errors.title = "Titles can be up to 120 characters.";
    if (!values.body) errors.body = "Please write something before publishing.";
    const tagCount = format.parseTags(values.tags, Infinity).length;
    if (tagCount > format.MAX_TAGS) {
        errors.tags = `A post can have up to ${format.MAX_TAGS} tags. You entered ${tagCount}.`;
    }
    if (values.linkUrl) {
        const link = normalizeLink(values.linkUrl);
        if (link) values.linkUrl = link;
        else errors.link = "Please enter a full web address, like https://example.com.";
    }
    if (req.uploadError) errors.images = req.uploadError;
    return { values, errors, isValid: Object.keys(errors).length === 0 };
}

// File inputs can't be refilled after a failed submit, so say so
function imageReselectNote(req, errors) {
    if (req.files.length && !errors.images) {
        errors.images = "Please choose your images again before saving.";
    }
}

async function renderDashboard(res, { status = 200, values = {}, errors = {} } = {}) {
    const [total, recent, tags, dailyPrompt] = await Promise.all([
        countPosts(), listPosts({ perPage: 3 }), listTags(), peekDailyPrompt()
    ]);
    // Don't make the page wait for Claude: start writing today's prompt,
    // and the page's script fetches it from /api/daily-prompt
    if (!dailyPrompt) getDailyPrompt().catch((err) => console.error("Daily prompt:", err.message));
    res.status(status).render("index.ejs", {
        total, recentPosts: recent.posts, existingTags: tags, values, errors, dailyPrompt
    });
}

async function renderEditForm(res, post, { status = 200, values, errors = {} }) {
    res.status(status).render("editPost.ejs", {
        pageTitle: `Edit: ${post.title}`, post, values, errors, existingTags: await listTags()
    });
}

// Builds page links that keep the current search and sort
function urlBuilder(basePath, { search, sort, page }) {
    return (overrides = {}) => {
        const merged = { q: search, sort, page, ...overrides };
        const params = new URLSearchParams();
        if (merged.q) params.set("q", merged.q);
        if (merged.sort && merged.sort !== "newest") params.set("sort", merged.sort);
        if (merged.page > 1) params.set("page", merged.page);
        const query = params.toString();
        return query ? `${basePath}?${query}` : basePath;
    };
}

function notFound(res, message = "We couldn't find that page.") {
    res.status(404).render("error.ejs", { pageTitle: "Not found", heading: "Page not found", message });
}

// Shared by /posts and /tags/:slug
async function renderPostList(req, res, tag = null) {
    const search = queryString(req.query.q).slice(0, 100);
    const sort = SORT_OPTIONS[req.query.sort] ? req.query.sort : "newest";
    const basePath = tag ? `/tags/${tag.slug}` : "/posts";

    const [result, tags] = await Promise.all([
        listPosts({ search, tagSlug: tag?.slug, sort, page: parsePage(req.query.page) }),
        listTags()
    ]);

    res.render("posts.ejs", {
        ...result,
        pageTitle: tag ? tag.name : "All posts",
        tag,
        tags,
        search,
        sort,
        basePath,
        pageUrl: urlBuilder(basePath, { search, sort, page: result.page })
    });
}

// ROUTES -----------------------------------------------------------

// Dashboard
app.get("/", (req, res) => renderDashboard(res));

// Today's writing prompt as JSON (waits for Claude if it's still being written)
app.get("/api/daily-prompt", async (req, res) => {
    res.set("Cache-Control", "no-store").json(await getDailyPrompt());
});

app.get("/bio", (req, res) => {
    res.render("bio.ejs");
});

// Browse, search, sort and page through posts
app.get("/posts", (req, res) => renderPostList(req, res));

// Create a post
app.post("/posts", handleUpload, async (req, res) => {
    const newImages = req.files.map((f) => f.filename);
    const { values, errors, isValid } = validatePost(req);
    if (!isValid) {
        removeImageFiles(newImages);
        imageReselectNote(req, errors);
        return renderDashboard(res, { status: 422, values, errors });
    }
    try {
        const id = await createPost({ ...values, newImages });
        res.redirect(`/posts/${id}?notice=published`);
    } catch (err) {
        removeImageFiles(newImages);
        throw err;
    }
});

// A single post
app.get("/posts/:id", async (req, res) => {
    const id = parseId(req.params.id);
    const post = id && await getPost(id);
    if (!post) return notFound(res, "That post doesn't exist. It may have been deleted.");

    const neighbors = await getNeighbors(id);
    res.render("post.ejs", { pageTitle: post.title, post, ...neighbors });
});

// Edit form
app.get("/posts/:id/edit", async (req, res) => {
    const id = parseId(req.params.id);
    const post = id && await getPost(id);
    if (!post) return notFound(res, "That post doesn't exist. It may have been deleted.");

    await renderEditForm(res, post, {
        values: {
            title: post.title,
            body: post.body,
            tags: post.tags.map((t) => t.name).join(", "),
            linkUrl: post.link_url || "",
            removeImageIds: []
        }
    });
});

// Save edits
app.post("/posts/:id", handleUpload, async (req, res) => {
    const id = parseId(req.params.id);
    const newImages = req.files.map((f) => f.filename);
    const post = id && await getPost(id);
    if (!post) {
        removeImageFiles(newImages);
        return notFound(res, "That post doesn't exist. It may have been deleted.");
    }

    const { values, errors, isValid } = validatePost(req);
    // Only images that belong to this post can be removed
    values.removeImageIds = values.removeImageIds.filter((imageId) => post.images.some((img) => img.id === imageId));
    const keptCount = post.images.length - values.removeImageIds.length;
    if (!errors.images && keptCount + newImages.length > MAX_IMAGES) {
        errors.images = `A post can have up to ${MAX_IMAGES} images. It has ${keptCount}, so you can add ${MAX_IMAGES - keptCount} more.`;
    }

    if (!isValid || errors.images) {
        removeImageFiles(newImages);
        imageReselectNote(req, errors);
        return renderEditForm(res, post, { status: 422, values, errors });
    }

    let removedFiles;
    try {
        removedFiles = await updatePost(id, { ...values, newImages });
    } catch (err) {
        removeImageFiles(newImages);
        throw err;
    }
    if (removedFiles === null) return notFound(res, "That post doesn't exist. It may have been deleted.");
    removeImageFiles(removedFiles);
    res.redirect(`/posts/${id}?notice=updated`);
});

// Delete a post
app.post("/posts/:id/delete", async (req, res) => {
    const id = parseId(req.params.id);
    if (id) removeImageFiles((await deletePost(id)) || []);
    res.redirect("/manage?notice=deleted");
});

// Manage (edit/delete) all posts
app.get("/manage", async (req, res) => {
    const result = await listPosts({ page: parsePage(req.query.page), perPage: 20 });
    res.render("managePosts.ejs", {
        ...result,
        pageTitle: "Manage posts",
        pageUrl: urlBuilder("/manage", { page: result.page })
    });
});

// Posts with a tag, e.g. /tags/recipes
app.get("/tags/:slug", async (req, res) => {
    const tag = await getTag(format.slugify(req.params.slug));
    if (!tag) return notFound(res, "There's no tag with that name.");
    await renderPostList(req, res, tag);
});

// Old addresses, kept so existing links still work
app.get("/recipes", (req, res) => res.redirect(301, "/tags/recipes"));
app.get("/view", (req, res) => res.redirect(301, "/posts"));
app.get("/edit", (req, res) => res.redirect(301, "/manage"));
app.get("/tags", (req, res) => res.redirect("/posts"));

// ERRORS -----------------------------------------------------------

app.use((req, res) => notFound(res));

// Express 5 sends errors from async routes here automatically
app.use((err, req, res, next) => {
    console.error(err);
    const dbHints = {
        ECONNREFUSED: "The database isn't reachable. Check that PostgreSQL is running and the settings in .env are right.",
        "28P01": "The database rejected the password in .env.",
        "3D000": "The database doesn't exist yet. Run npm run db:setup.",
        "42P01": "The database tables don't exist yet. Run npm run db:setup."
    };
    res.status(500).render("error.ejs", {
        pageTitle: "Something went wrong",
        heading: "Something went wrong",
        message: dbHints[err.code] || "Please try again in a moment."
    });
});

app.listen(port, () => {
    console.log(`Listening on http://localhost:${port}`);
    // Have today's prompt ready before the first visit (does nothing if it's already saved)
    getDailyPrompt().catch((err) => console.error("Daily prompt:", err.message));
});
