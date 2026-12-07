# Blog Web App
A personal blog built with Node.js, Express, EJS and PostgreSQL.

## Features
- Write, edit and delete posts, with a confirmation before deleting
- A page for each post, with reading time, publish and "updated" dates, and previous/next links
- An optional link to another site and up to 5 images per post (JPG, PNG, GIF or WebP, 5 MB each), saved in `public/uploads`
- Tags on posts, with suggested tags (Travel, Recipes, Art, Literature, Education, Family) and a page for each tag
- A daily writing prompt on the dashboard, written by Claude (falls back to a built-in list without Claude API credentials)
- Search by title or text, sort (newest, oldest, A–Z) and 10 posts per page

## Setup
1. Install [PostgreSQL](https://www.postgresql.org/download/) and Node.js.
2. Install dependencies:
   ```
   npm install
   ```
3. Copy `.env.example` to `.env` and fill in your PostgreSQL password.
4. Create the database, tables and starter recipe posts:
   ```
   npm run db:setup
   ```
5. Optional, for AI writing prompts: sign in with `ant auth login`, or add `ANTHROPIC_API_KEY` to `.env`.
6. Start the server, then open http://localhost:3000:
   ```
   npm start
   ```
   Use `npm run dev` instead to restart automatically when files change.
