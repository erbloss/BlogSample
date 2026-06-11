import express from "express";
import bodyParser from "body-parser";

const app = express();
const port = 3000;

// to locally store previously created posts
let postsDict = {};

app.use(express.static("public"));

app.use(bodyParser.urlencoded({ extended: true }));

// ROUTING
app.get("/", (req, res) => {
    res.render("index.ejs", {
        posts: postsDict
    });
});

app.get("/bio", (req, res) => {
    res.render("bio.ejs");
});

app.get("/recipes", (req, res) => {
    res.render("recipes.ejs");
})

app.get("/view", (req, res) => {
    res.render("viewPosts.ejs");
})

app.get("/edit", (req, res) => {
    res.render("editPosts.ejs");
})

// handle submit post
app.post("/submit", (req, res) => {
    // get info from body
    const postTitle = req.body["postTitle"];
    const postBody = req.body["postBody"];
    postsDict[postTitle] = postBody;

    console.log(postsDict); // testing

    // send user to post viewing page
    res.render("index.ejs", {
        posts: postsDict
    });

    //info to pass into main page on submit action
});



app.listen(port, () => {
    console.log(`Listening on port ${port}`);
});