// All database queries for posts and tags live here
import pool from "../db/index.js";
import { parseTags } from "./format.js";

export const SORT_OPTIONS = {
    newest: { label: "Newest first", orderBy: "p.created_at DESC, p.id DESC" },
    oldest: { label: "Oldest first", orderBy: "p.created_at ASC, p.id ASC" },
    title: { label: "Title A–Z", orderBy: "LOWER(p.title) ASC, p.id ASC" }
};

// Each post row comes back with its tags as a JSON array: [{ name, slug }]
// and its images in order: [{ id, filename }]
const POST_COLUMNS = `
    p.id, p.title, p.body, p.link_url, p.created_at, p.updated_at,
    (SELECT COALESCE(json_agg(json_build_object('id', i.id, 'filename', i.filename) ORDER BY i.position, i.id), '[]')
       FROM post_images i WHERE i.post_id = p.id) AS images,
    COALESCE(
        json_agg(json_build_object('name', t.name, 'slug', t.slug) ORDER BY t.name)
            FILTER (WHERE t.id IS NOT NULL),
        '[]'
    ) AS tags
`;

const POST_JOINS = `
    FROM posts p
    LEFT JOIN post_tags pt ON pt.post_id = p.id
    LEFT JOIN tags t ON t.id = pt.tag_id
`;

// Escape % and _ so a search for "100%" matches literally
function likePattern(text) {
    return `%${text.replace(/[\\%_]/g, "\\$&")}%`;
}

export async function listPosts({ search = "", tagSlug = "", sort = "newest", page = 1, perPage = 10 } = {}) {
    const conditions = [];
    const params = [];

    if (search) {
        params.push(likePattern(search));
        conditions.push(`(p.title ILIKE $${params.length} OR p.body ILIKE $${params.length})`);
    }
    if (tagSlug) {
        params.push(tagSlug);
        conditions.push(`EXISTS (
            SELECT 1 FROM post_tags fpt JOIN tags ft ON ft.id = fpt.tag_id
            WHERE fpt.post_id = p.id AND ft.slug = $${params.length}
        )`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const orderBy = (SORT_OPTIONS[sort] || SORT_OPTIONS.newest).orderBy;

    const countResult = await pool.query(`SELECT COUNT(*)::int AS total FROM posts p ${where}`, params);
    const total = countResult.rows[0].total;
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    const currentPage = Math.min(Math.max(1, page), totalPages);

    const { rows } = await pool.query(
        `SELECT ${POST_COLUMNS} ${POST_JOINS} ${where}
         GROUP BY p.id ORDER BY ${orderBy}
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, perPage, (currentPage - 1) * perPage]
    );

    return { posts: rows, total, page: currentPage, totalPages, perPage };
}

export async function countPosts() {
    const { rows } = await pool.query("SELECT COUNT(*)::int AS total FROM posts");
    return rows[0].total;
}

export async function getPost(id) {
    const { rows } = await pool.query(`SELECT ${POST_COLUMNS} ${POST_JOINS} WHERE p.id = $1 GROUP BY p.id`, [id]);
    return rows[0] || null;
}

// The posts published just before and just after this one
// (Compared in SQL: JavaScript dates would drop PostgreSQL's microseconds.)
export async function getNeighbors(postId) {
    const current = "(SELECT created_at, id FROM posts WHERE id = $1)";
    const [older, newer] = await Promise.all([
        pool.query(
            `SELECT id, title FROM posts WHERE (created_at, id) < ${current} ORDER BY created_at DESC, id DESC LIMIT 1`,
            [postId]
        ),
        pool.query(
            `SELECT id, title FROM posts WHERE (created_at, id) > ${current} ORDER BY created_at ASC, id ASC LIMIT 1`,
            [postId]
        )
    ]);
    return { older: older.rows[0] || null, newer: newer.rows[0] || null };
}

async function saveTags(client, postId, tagInput) {
    await client.query("DELETE FROM post_tags WHERE post_id = $1", [postId]);
    for (const tag of parseTags(tagInput)) {
        // Reuse the tag if its slug exists already, keeping its original name
        const { rows } = await client.query(
            `INSERT INTO tags (name, slug) VALUES ($1, $2)
             ON CONFLICT (slug) DO UPDATE SET name = tags.name
             RETURNING id`,
            [tag.name, tag.slug]
        );
        await client.query("INSERT INTO post_tags (post_id, tag_id) VALUES ($1, $2)", [postId, rows[0].id]);
    }
}

async function addImages(client, postId, filenames) {
    const { rows } = await client.query(
        "SELECT COALESCE(MAX(position), -1) AS last FROM post_images WHERE post_id = $1", [postId]
    );
    let position = rows[0].last + 1;
    for (const filename of filenames) {
        await client.query(
            "INSERT INTO post_images (post_id, filename, position) VALUES ($1, $2, $3)",
            [postId, filename, position++]
        );
    }
}

async function inTransaction(work) {
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const result = await work(client);
        await client.query("COMMIT");
        return result;
    } catch (err) {
        await client.query("ROLLBACK");
        throw err;
    } finally {
        client.release();
    }
}

export function createPost({ title, body, tags, linkUrl, newImages = [] }) {
    return inTransaction(async (client) => {
        const { rows } = await client.query(
            "INSERT INTO posts (title, body, link_url) VALUES ($1, $2, $3) RETURNING id",
            [title, body, linkUrl || null]
        );
        await saveTags(client, rows[0].id, tags);
        await addImages(client, rows[0].id, newImages);
        return rows[0].id;
    });
}

// Returns null if the post doesn't exist, otherwise the filenames of removed images
// (so the caller can delete the files once the database change has succeeded)
export function updatePost(id, { title, body, tags, linkUrl, newImages = [], removeImageIds = [] }) {
    return inTransaction(async (client) => {
        const { rowCount } = await client.query(
            "UPDATE posts SET title = $1, body = $2, link_url = $3, updated_at = NOW() WHERE id = $4",
            [title, body, linkUrl || null, id]
        );
        if (rowCount === 0) return null;
        await saveTags(client, id, tags);
        const removed = await client.query(
            "DELETE FROM post_images WHERE post_id = $1 AND id = ANY($2::int[]) RETURNING filename",
            [id, removeImageIds]
        );
        await addImages(client, id, newImages);
        return removed.rows.map((r) => r.filename);
    });
}

// Returns the deleted post's image filenames, or null if it didn't exist
export function deletePost(id) {
    return inTransaction(async (client) => {
        const images = await client.query("SELECT filename FROM post_images WHERE post_id = $1", [id]);
        const { rowCount } = await client.query("DELETE FROM posts WHERE id = $1", [id]);
        return rowCount ? images.rows.map((r) => r.filename) : null;
    });
}

export async function getTag(slug) {
    const { rows } = await pool.query("SELECT id, name, slug FROM tags WHERE slug = $1", [slug]);
    return rows[0] || null;
}

// Tags that are on at least one post, with how many posts use each
export async function listTags() {
    const { rows } = await pool.query(`
        SELECT t.name, t.slug, COUNT(pt.post_id)::int AS count
        FROM tags t JOIN post_tags pt ON pt.tag_id = t.id
        GROUP BY t.id ORDER BY LOWER(t.name)
    `);
    return rows;
}
