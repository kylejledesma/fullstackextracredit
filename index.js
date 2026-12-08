// Load the Express library (a web framework for Node) and store it in the variable "express".
let express = require('express');
// Call express() to create the application object. "app" is what we attach routes and middleware to.
let app = express();
// Load Node's built-in "path" module, which builds file paths that work on any operating system.
let path = require("path");
// Load body-parser, which reads data sent in a request body (forms/JSON) and puts it on req.body.
let bodyParser = require("body-parser");
// Load express-session, which gives each visitor a server-side session tracked by a cookie.
let session = require("express-session");

// Register middleware that parses HTML form data (application/x-www-form-urlencoded) into req.body.
// extended: true lets the parser handle nested objects/arrays in the form data.
app.use(bodyParser.urlencoded({ extended: true }));
// Register middleware that parses JSON request bodies into req.body.
app.use(bodyParser.json());

// Tell Express to use EJS as the template engine, so res.render("x") looks for x.ejs.
app.set("view engine", "ejs");
// Tell Express where the template files live: the "views" folder next to this file (__dirname = this file's folder).
app.set("views", path.join(__dirname, "views"));

// Serve everything in the "public" folder (images, CSS, etc.) directly to the browser as static files.
app.use(express.static(path.join(__dirname, "public")));

// Use the PORT environment variable if the server sets one, otherwise default to port 3000.
const port = process.env.PORT || 3000;

// Load Knex (a query builder) and immediately call it with a configuration object to create the "knex" database handle.
const knex = require("knex")({
    // Tell Knex we are talking to PostgreSQL by using the "pg" driver.
    client: "pg",
    // The connection settings; each one comes from an environment variable or falls back to a local default.
    connection: process.env.DATABASE_URL
    ? {
            connectionString: process.env.DATABASE_URL,
            ssl: { rejectUnauthorized: false },
    }
    : {
        // The database server address (localhost = this same computer).
        host: process.env.DB_HOST || "localhost",
        // The database username.
        user: process.env.DB_USER || "postgres",
        // The database password.
        password: process.env.DB_PASSWORD || "admin",
        // The name of the database to use.
        database: process.env.DB_NAME || "test2",
        // The port PostgreSQL listens on (5432 is the default).
        port: process.env.DB_PORT || 5432
    }
});

// Cookie related stuff
// Register the session middleware so every request gets a req.session object.
app.use(session({
    // A secret string used to sign the session cookie so it can't be forged.
    secret: process.env.SESSION_SECRET || "workshop_catalog_secret",
    // Don't re-save the session to the store if nothing changed during the request.
    resave: false,
    // Don't create a session (or cookie) for visitors until we actually store something in it.
    saveUninitialized: false
}));

// Send anyone who hasn't logged in back to the home page
// requireLogin is a custom middleware function: it runs before a route handler to guard protected pages.
function requireLogin(req, res, next) {
    // If the session says this visitor logged in...
    if (req.session.loggedIn) {
        // ...call next() to continue on to the real route handler.
        next();
    } else {
        // ...otherwise redirect them to the home page and stop here.
        res.redirect("/");
    }
}

// Sets loggedIn for Navbar rendering
// This middleware has no path, so it runs on EVERY request before the routes below.
app.use((req, res, next) => {
    // res.locals values are automatically available in every EJS template. Default to false if not logged in.
    res.locals.loggedIn = req.session.loggedIn || false;
    // Pass control on to the next middleware/route.
    next();
});

/* --------------------------- HOMEPAGE ---------------------------*/
/* ------------------ HOMEPAGE middleware -------------------------*/
// Handle GET requests to "/" (the home page).
app.get("/", (req, res) => {
    // Log the host name the visitor used (useful for debugging).
    console.log(req.hostname);
    // Log the URL path that was requested.
    console.log(req.url);
    // Render views/index.ejs and pass it the loggedIn flag from the session.
    res.render("index", { loggedIn: req.session.loggedIn });
});

// Checks login credentials
// Handle the login form, which is submitted with POST to "/login".
app.post("/login", (req, res) => {
    // Start a query: SELECT * FROM users ...
    knex.select().from("users")
        // ...WHERE user_email equals the "username" field the user typed in the form...
        .where("user_name", req.body.username)
        // ...AND user_password equals the "password" field they typed.
        .andWhere("user_password", req.body.password)
        // Run the query; "users" is the array of matching rows once the database responds.
        .then(users => {
            // No rows matched, so the email/password combination is wrong.
            if (users.length === 0) {
                // Record in the session that the visitor is NOT logged in.
                req.session.loggedIn = false;
                // Send back a tiny page that shows an alert and then sends the browser back to the home page.
                res.send("<script>alert('Credentials not found. Cannot log in'); window.location.href = '/';</script>");
            } else {
                // A match was found; take the first (only) row.
                const user = users[0];
                // Mark the session as logged in.
                req.session.loggedIn = true;
                // Save a small object of user info in the session so pages can show it later.
                req.session.user = {
                    // The user's first name, shown in the greeting.
                    name: user.user_name
                };
                // Login worked, so call /workshops to list workshops.
                res.redirect("/workshops");
            }
        })
        // If the query itself fails (for example the database is down), run this error handler.
        .catch(err => {
            // Print the error on the server console.
            console.log(err);
            // Reply with HTTP status 500 (server error) and the message text.
            res.status(500).send("Database error: " + err.message);
    });
});

/* ------------------------- WORKSHOPS -------------------------*/
/* ----------------- WORKSHOPS CRUD Middleware ------------------*/
// Handle GET "/workshops": list the logged-in user's workshops.
app.get("/workshops", requireLogin, (req, res) => {
    // SELECT these columns FROM the workshops table...
    knex.select("workshop_id", "title", "facilitator", "location", "description").from("workshops")
        // When the rows come back...
        .then(workshops => {
            // ...render index.ejs and pass the array as "workshops".
            res.render("index", { workshops: workshops });
        })
        // On a database error...
        .catch(err => {
            // ...log it...
            console.log(err);
            // ...and reply with a 500 error.
            res.status(500).send("Database error: " + err.message);
        });
});

// Handle GET "/addWorkshop": show the empty add-workshop form.
app.get("/addWorkshop", requireLogin, (req, res) => {
    // Render add.ejs.
    res.render("add");
});

// Handle the add workshop form (POST).
app.post("/addWorkshop", requireLogin, (req, res) => {
    // Start an INSERT query with the column values.
    knex.insert({
        // Workshop title from the form.
        title: req.body.title,
        // Facilitator from the form.
        facilitator: req.body.facilitator,
        // Location from the form.
        location: req.body.location,
        // Description from the form.
        description: req.body.description
    // Insert into the workshops table.
    }).into("workshops")
    // After inserting...
    .then(() => {
        // ...go to the workshops list.
        res.redirect("/workshops");
    })
    // On a database error...
    .catch(err => {
        // ...log it...
        console.log(err);
        // ...and reply with a 500 error.
        res.status(500).send("Database error: " + err.message);
    });
});

// Handle POST "/deleteWorkshop/<id>" (the Delete button's form).
app.post("/deleteWorkshop/:workshop_id", requireLogin, (req, res) => {
    // Start a DELETE query on the workshops table.
    knex.delete().from("workshops")
        // Only the row whose id matches the URL parameter.
        .where("workshop_id", req.params.workshop_id)
        // After deleting...
        .then(() => {
            // ...go back to the workshop list on index.ejs.
            res.redirect("/workshops");
        })
        // On error...
        .catch(err => {
            // ...log it...
            console.log(err);
            // ...and reply with a 500 error.
            res.status(500).send("Database error: " + err.message);
        });
});

// Edit workshop route. This route will render the edit page with the workshop's information pre-filled in the form.
// Handle GET "/editWorkshop/<id>" to show the edit form for one workshop.
app.get("/editWorkshop/:workshop_id", requireLogin, (req, res) => {
    // SELECT * FROM workshops...
    knex.select().from("workshops")
        // ...WHERE the id matches the URL...
        .where("workshop_id", req.params.workshop_id)
        // ...returning just one row.
        .first()
        // "workshops" is that single row, or undefined.
        .then(workshops => {
            // No row found.
            if (!workshops) {
                // Reply with 404.
                res.status(404).send("Workshop not found");
            } else {
                // Render edit.ejs with the row as "workshop" to pre-fill the form.
                res.render("edit", { workshop: workshops });
            }
        })
        // On a database error...
        .catch(err => {
            // ...log it...
            console.log(err);
            // ...and reply with a 500 error.
            res.status(500).send("Database error: " + err.message);
        });
});

// Handle the edit-workshop form (POST).
app.post("/editWorkshop/:workshop_id", requireLogin, (req, res) => {
    // Start an UPDATE query that sets these columns.
    knex.update({
        // Workshop title from the form.
        title: req.body.title,
        // Facilitator from the form.
        facilitator: req.body.facilitator,
        // Location from the form.
        location: req.body.location,
        // Description from the form.
        description: req.body.description
    // Update the workshops table.
    }).into("workshops")
    // Only the row with this id.
    .where("workshop_id", req.params.workshop_id)
    // After updating...
    .then(() => {
        // ...go back to the workshops list in index.ejs.
        res.redirect("/workshops");
    })
    // On a database error...
    .catch(err => {
        // ...log it...
        console.log(err);
        // ...and reply with a 500 error.
        res.status(500).send("Database error: " + err.message);
    })
});

// Logout route. A trick to logging out is destroying the session. Then redirect to the home page.
// Handle GET "/logout".
app.get("/logout", (req, res) => {
    // Delete the session data on the server; the callback runs when finished (err is set if it failed).
    req.session.destroy(err => {
        // If destroying the session failed...
        if (err) {
            // ...log the error...
            console.log(err);
            // ...and reply with a 500 error.
            res.status(500).send("Database error: " + err.message);
        } else {
            // Otherwise the visitor is logged out, so send them to the home page.
            res.redirect("/");
        }
    });
});

// Start the web server listening on the chosen port; the arrow function runs once it is ready and prints a message.
app.listen(port, () => console.log("The server is listening for a client."));
