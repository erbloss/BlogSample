import "dotenv/config";
import pg from "pg";

// pg reads PGHOST, PGPORT, PGUSER, PGPASSWORD and PGDATABASE from the environment (.env)
const pool = new pg.Pool();

pool.on("error", (err) => {
    console.error("Unexpected database error:", err.message);
});

export default pool;
