// Creates the database (if needed), the tables, and the starter recipe posts.
// Run with: npm run db:setup
import "dotenv/config";
import fs from "node:fs/promises";
import pg from "pg";

const dbName = process.env.PGDATABASE || "blog";

const starterRecipes = [
    {
        title: "Banana Bread",
        body: "Moist, simple and a great way to use up ripe bananas.",
        linkUrl: "https://breaddad.com/easy-banana-bread-recipe/"
    },
    {
        title: "Tepache",
        body: "A lightly fermented pineapple drink that's fizzy, tangy and easy to make at home.",
        linkUrl: "https://www.liveeatlearn.com/pineapple-tepache"
    },
    {
        title: "Coconut Curry",
        body: "A cozy Thai-style curry with a creamy coconut base.",
        linkUrl: "https://elitecookingrecipes.com/thai-coconut-curry/"
    },
    {
        title: "Tiramisu",
        body: "The classic Italian dessert of coffee-soaked ladyfingers and mascarpone cream.",
        linkUrl: "https://bakewithzoha.com/best-classic-italian-tiramisu/"
    }
];

async function createDatabaseIfMissing() {
    // Connect to the default "postgres" database to check for ours
    const admin = new pg.Client({ database: "postgres" });
    await admin.connect();
    try {
        const { rowCount } = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [dbName]);
        if (rowCount === 0) {
            // Database names can't be query parameters, so quote it as an identifier
            await admin.query(`CREATE DATABASE ${pg.escapeIdentifier(dbName)}`);
            console.log(`Created database "${dbName}".`);
        } else {
            console.log(`Database "${dbName}" already exists.`);
        }
    } finally {
        await admin.end();
    }
}

async function createTablesAndSeed() {
    const client = new pg.Client({ database: dbName });
    await client.connect();
    try {
        const schema = await fs.readFile(new URL("./schema.sql", import.meta.url), "utf8");
        await client.query(schema);
        console.log("Tables are ready.");

        const { rows } = await client.query("SELECT COUNT(*)::int AS count FROM posts");
        if (rows[0].count > 0) {
            console.log("Posts already exist, so no starter posts were added.");
            return;
        }

        await client.query("BEGIN");
        const tag = await client.query(
            "INSERT INTO tags (name, slug) VALUES ('Recipes', 'recipes') ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name RETURNING id"
        );
        for (const recipe of starterRecipes) {
            const post = await client.query(
                "INSERT INTO posts (title, body, link_url) VALUES ($1, $2, $3) RETURNING id",
                [recipe.title, recipe.body, recipe.linkUrl]
            );
            await client.query("INSERT INTO post_tags (post_id, tag_id) VALUES ($1, $2)", [post.rows[0].id, tag.rows[0].id]);
        }
        await client.query("COMMIT");
        console.log(`Added ${starterRecipes.length} starter recipe posts tagged "Recipes".`);
    } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        throw err;
    } finally {
        await client.end();
    }
}

try {
    await createDatabaseIfMissing();
    await createTablesAndSeed();
    console.log("Database setup complete.");
} catch (err) {
    console.error("Database setup failed:", err.message);
    if (err.code === "28P01") {
        console.error("The password in .env was rejected. Check PGUSER and PGPASSWORD.");
    }
    process.exitCode = 1;
}
