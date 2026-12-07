import express from "express";
import bodyParser from "body-parser";

const app = express();
const port = 3000;

// Site-wide values available in every view
app.locals.siteName = "My Blog";

// to locally store previously created posts (newest first)
const posts = [];
let nextId = 1;

app.use(express.static("public"));
app.use(bodyParser.urlencoded({ extended: true }));

// Expose the current path so the nav can highlight the active page
app.use((req, res, next) => {
    res.locals.currentPath = req.path;
    next();
});

// ROUTING
app.get("/", (req, res) => {
    res.render("index.ejs", {
        posts,
        posted: req.query.posted === "1"
    });
});

app.get("/bio", (req, res) => {
    res.render("bio.ejs");
});

app.get("/recipes", (req, res) => {
    res.render("recipes.ejs");
});

app.get("/view", (req, res) => {
    res.render("viewPosts.ejs", { posts });
});

app.get("/edit", (req, res) => {
    res.render("editPosts.ejs");
});

// handle submit post
app.post("/submit", (req, res) => {
    const title = (req.body.postTitle || "").trim();
    const body = (req.body.postBody || "").trim();

    if (!title || !body) {
        return res.redirect("/");
    }

    posts.unshift({ id: nextId++, title, body, createdAt: new Date() });

    // Redirect after POST so a page refresh doesn't resubmit the form
    res.redirect("/?posted=1");
});

app.listen(port, () => {
    console.log(`Listening on port ${port}`);
});
