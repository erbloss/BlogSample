# Blog Web App
A personal blog built with Node.js, Express, EJS and PostgreSQL, with a daily writing prompt written by Claude.

## Screenshots

### Dashboard
Write a new post, see today's writing prompt from Claude, and check how many posts you've published.

![Dashboard with the new post form, today's writing prompt and the post count](public/screenshots/ss_dashboard.png)

### All posts
Search, sort and filter posts by tag. Each card shows an excerpt, reading time, tags and a cover image when the post has one.

![All posts page with the search bar, tag filters and a grid of post cards](public/screenshots/ss_all_posts.png)

### Viewing a post
Read the full post, edit or delete it, and move to the previous or next post.

![A single post with its tag, Edit and Delete buttons, and previous and next post links](public/screenshots/ss_view_post.png)

## Features

**Writing**
- Write, edit and delete posts, with a confirmation before deleting
- Add up to 5 tags per post, typed as a comma-separated list or picked from suggestions (Travel, Recipes, Art, Literature, Education, Family, plus any tags already in use)
- Attach up to 5 images per post (JPG, PNG, GIF or WebP, 5 MB each), with previews before uploading
- Add an optional link to another site, shown as a "Visit link" card at the end of the post
- Clear messages next to each field when something needs fixing, without losing what you typed

**Reading**
- A page for each post, with an image gallery, reading time, publish and "updated" dates, and previous/next links
- Post cards with an excerpt, cover image and tags
- A page for each tag (for example `/tags/recipes`)
- Search by title or text, sort (newest, oldest, A–Z) and browse 10 posts per page

**Dashboard**
- A form for new posts, a post count, and the three most recent posts
- A daily writing prompt written by Claude, generated once a day and saved. Without Claude API credentials, a prompt from a built-in list is shown instead. "Write about this" starts a new post from the prompt.

**Accessibility and design**
- Works by keyboard and with screen readers: labeled fields, visible focus, a skip-to-content link
- Text colors chosen for readable contrast
- Layout adapts to phones
- Animations stop when the device is set to reduce motion

## Built with
- [Express](https://expressjs.com/) 5 and [EJS](https://ejs.co/) templates
- [PostgreSQL](https://www.postgresql.org/) through [node-postgres](https://node-postgres.com/) (`pg`)
- [Multer](https://github.com/expressjs/multer) for image uploads
- The [Anthropic SDK](https://github.com/anthropics/anthropic-sdk-typescript) (`@anthropic-ai/sdk`) for the daily prompt, using Claude Opus 5.5
- Plain CSS and a small script for the interactive parts, with no front-end framework

## Setup
1. Install [PostgreSQL](https://www.postgresql.org/download/) and [Node.js](https://nodejs.org/) (version 20 or later).
2. Install dependencies:
   ```
   npm install
   ```
3. Copy `.env.example` to `.env` and fill in your PostgreSQL password (see [Environment variables](#environment-variables)).
4. Create the database, its tables and four starter recipe posts:
   ```
   npm run db:setup
   ```
   It's safe to run again later. It adds any missing tables and never removes posts.
5. Optional, for Claude's daily writing prompts: sign in with `ant auth login`, or add `ANTHROPIC_API_KEY` to `.env`. The Claude API is billed separately from a claude.ai subscription, so the account needs credits.
6. Start the server, then open http://localhost:3000:
   ```
   npm start
   ```

## Scripts
| Command | What it does |
|---|---|
| `npm start` | Runs the site |
| `npm run dev` | Runs the site and restarts it whenever a file changes |
| `npm run db:setup` | Creates the database, tables and starter posts |

## Environment variables
Set these in `.env`. It's listed in `.gitignore`, so passwords and keys stay out of Git.

| Variable | Needed? | Description |
|---|---|---|
| `PGHOST` | Yes | Database server, usually `localhost` |
| `PGPORT` | Yes | Database port, usually `5432` |
| `PGUSER` | Yes | Database user, usually `postgres` |
| `PGPASSWORD` | Yes | That user's password |
| `PGDATABASE` | Yes | Database name, for example `blog` (created by `npm run db:setup`) |
| `ANTHROPIC_API_KEY` | No | Claude API key for the daily prompt. Not needed if you've run `ant auth login`. |
| `PORT` | No | Port for the website (default `3000`) |

## Project structure
```
index.js            Routes, form validation and error pages
db/
  schema.sql        Tables: posts, tags, post_tags, post_images, daily_prompts
  setup.js          Creates the database and adds starter posts
  index.js          Shared database connection
lib/
  posts.js          Database queries for posts, tags and images
  uploads.js        Image upload checks and storage
  dailyPrompt.js    Daily writing prompt from Claude, with a built-in fallback
  format.js         Helpers: safe post text, excerpts, reading time, dates, tags
views/              EJS pages, with shared pieces in views/partials/
public/
  styles/main.css   All styles, with colors and spacing set as variables at the top
  js/app.js         Delete confirmation, tag suggestions, image previews, daily prompt
  uploads/          Uploaded images (not committed to Git)
```

## Pages
| Address | Page |
|---|---|
| `/` | Dashboard |
| `/posts` | All posts, with search, sort, tag filters and pages |
| `/posts/:id` | A single post |
| `/posts/:id/edit` | Edit a post |
| `/manage` | Edit or delete posts |
| `/tags/:tag` | Posts with a tag, such as `/tags/travel` |
| `/bio` | About the writer |

## Notes
- Posts and tags are stored in PostgreSQL, and uploaded images in `public/uploads`. Neither is part of the Git repository, so a fresh copy starts with only the starter posts.
- Deleting a post also deletes its images.
- The site has no login, so anyone who can open it can create, edit and delete posts. Add authentication before putting it on the public internet.
