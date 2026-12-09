let express = require('express');
let app = express();
let path = require("path");    
let bodyParser = require("body-parser");
let session = require("express-session");
let multer = require("multer");
let fs = require("fs");

app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

app.use(express.static(path.join(__dirname, "public")));

const userImgsDir = path.join(__dirname, "public", "images", "users");

const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, userImgsDir);
    },
    filename: function (req, file, cb) {
        cb(null, path.basename(file.originalname));
    }
});

const upload = multer({
    storage: storage,
    limits: { fileSize: 5 * 1024 * 1024 }, // Limit file size to 5MB
    fileFilter: (req, file, cb) => {
        let validName = /^[a-zA-Z0-9_\-\.\, ]+.jpg+$/.test(file.originalname);
        if (file.mimetype === "image/jpeg" && validName) {
            cb(null, true);
        } else {
            cb(new Error("Only image files are allowed!"), false);
        }
    }
});

const port = process.env.PORT || 3000;

const knex = require("knex")({
    client: "pg",
    connection:  process.env.DATABASE_URL
    ? {
            connectionString: process.env.DATABASE_URL,
            ssl: { rejectUnauthorized: false },
    }
    : {
        host: process.env.DB_HOST || "localhost",
        user: process.env.DB_USER || "postgres",
        password: process.env.DB_PASSWORD || "admin",
        database: process.env.DB_NAME || "country_catalog",
        port: process.env.DB_PORT || 5432
    }
});

// Cookie related stuff?
app.use(session({
    secret: process.env.SESSION_SECRET || "country_catalog_secret",
    resave: false,
    saveUninitialized: false
}));

// Send anyone who hasn't logged in back to the home page
function requireLogin(req, res, next) {
    if (req.session.loggedIn) {
        next();
    } else {
        res.redirect("/");
    }
}

// Sets loggedIn for Navbar rendering
app.use((req, res, next) => {
    res.locals.loggedIn = req.session.loggedIn || false;
    res.locals.user = req.session.user || null;
    next();
});

// Homepage
app.get("/", (req, res) => {     
    console.log(req.hostname);
    console.log(req.url); 
    res.render("index", { loggedIn: req.session.loggedIn });
});

// Checks login credentials
app.post("/login", (req, res) => {
    knex.select().from("users")
        .where("user_email", req.body.username)
        .andWhere("user_password", req.body.password)
        .then(users => {
            if (users.length === 0) {
                req.session.loggedIn = false;
                res.send("<script>alert('cannot log in'); window.location.href = '/';</script>");
            } else {
                const user = users[0];
                req.session.loggedIn = true;
                req.session.user = {
                    name: user.user_first,
                    picture: user.user_image,
                    email: user.user_email
                };
                res.redirect("/");
            }
        })
        .catch(err => {
            console.log(err);
            res.status(500).send("Database error: " + err.message);
    });
});


/* --------------------------- SIGNUP ---------------------------*/
/* ------------------ signUp CRUD Middleware --------------------*/
app.get("/signup", (req, res) => {
    res.render("signup", { hideAuth: true });
});

app.post("/signup", upload.single("user_image"), (req, res) => {
    knex.insert({
        user_email: req.body.user_email,
        user_first: req.body.user_first,
        user_last: req.body.user_last,
        user_password: req.body.user_password,
        user_image: req.file? req.file.filename : null
    }).into("users")
    .then(() => {
        req.session.loggedIn = true;
        req.session.user = {
            name: req.body.user_first,
            picture: req.file? req.file.filename : null,
            email: req.body.user_email
        };
        res.redirect("/");
    })
    .catch(err => {
        console.log(err);
        res.status(500).send("Database error: " + err.message);
    });
});

/* --------------------------- USERS ----------------------------*/
/* ------------------ users CRUD Middleware ---------------------*/
app.get("/users", requireLogin, (req, res) => {
    knex.select("user_email", "user_first", "user_last", "user_image").from("users")
        .then(users => {
            res.render("users", { users: users });
        })
        .catch(err => {
            console.log(err);
            res.status(500).send("Database error: " + err.message);
        });
});

app.post("/deleteUser/:user_email", requireLogin, (req, res) => {
    knex.delete().from("users")
        .where("user_email", req.params.user_email)
        .then(() => {
            res.redirect("/users");
        })
        .catch(err => {
            console.log(err);
            res.status(500).send("Database error: " + err.message);
        });
});

// Edit user route. This route will render the edit page with the user's information pre-filled in the form.
app.get("/editUser/:user_email", requireLogin, (req, res) => {
    knex.select().from("users")
        .where("user_email", req.params.user_email)
        .first()
        .then(users => {
            if (!users) {
                res.status(404).send("User not found");
            } else {
                res.render("edit", { user: users });
            }
        })
        .catch(err => {
            console.log(err);
            res.status(500).send("Database error: " + err.message);
        });
});

app.post("/editUser/:user_email", requireLogin, upload.single("user_image"), (req, res) => {
    knex.update({
        user_first: req.body.user_first,
        user_last: req.body.user_last,
        user_password: req.body.user_password,
        user_image: req.file? req.file.filename : null
    }).into("users")
    .where("user_email", req.params.user_email)
    .then(() => {
        res.redirect("/users");
    })
    .catch(err => {
        console.log(err);
        res.status(500).send("Database error: " + err.message);
    })
});

/* ------------------------- ADD COUNTRY -------------------------*/
/* ----------------- addCountry CRUD Middleware ------------------*/
app.get("/countries", requireLogin, (req, res) => {
    knex.select("country_id", "country_name", "popular_site", "capital", "population", "visited").from("country")
        .where("user_email", req.session.user.email)
        .then(countries => {
            res.render("countries", { countries: countries });
        })
        .catch(err => {
            console.log(err);
            res.status(500).send("Database error: " + err.message);
        });
});

// API Section
app.get("/api/country", requireLogin, (req, res) => {
    const name = (req.query.country || "").trim();
    if (!name || name.length > 100) {
        return res.status(400).json({ error: "Invalid country" });
    }

    // Only look up countries that exist in our own table
    knex.select("country_id").from("country").where("country_name", name).first()
        .then(row => {
            if (!row) {
                return res.status(400).json({ error: "Invalid country" });
            }
            return fetch(`https://nominatim.openstreetmap.org/search?country=${encodeURIComponent(name)}&format=jsonv2&limit=1`, {
                headers: {
                    "User-Agent": "cougar-bytes-class-project",
                    "Accept-Language": "en"
                }
            })
            .then(response => response.json())
            .then(places => {
                if (places.length === 0) {
                    return res.status(404).json({ error: "Place not found" });
                }
                res.json({
                    name: name,
                    lat: Number(places[0].lat),
                    lon: Number(places[0].lon),
                    zoom: 5
                });
            });
        })
        .catch(err => {
            console.error(err);
            res.status(500).json({ error: "Error retrieving map" });
        });
});

app.get("/addCountry", requireLogin, (req, res) => {
    res.render("addCountry");
});

app.post("/addCountry", requireLogin, (req, res) => {
    knex.insert({
        country_name: req.body.country_name,
        popular_site: req.body.popular_site,
        capital: req.body.capital,
        population: req.body.population,
        visited: req.body.visited === "T" ? "T" : "F",
        user_email: req.session.user.email
    }).into("country")
    .then(() => {
        res.redirect("/countries");
    })
    .catch(err => {
        console.log(err);
        res.status(500).send("Database error: " + err.message);
    });
});

app.post("/deleteCountry/:country_id", requireLogin, (req, res) => {
    knex.delete().from("country")
        .where("country_id", req.params.country_id)
        .then(() => {
            res.redirect("/countries");
        })
        .catch(err => {
            console.log(err);
            res.status(500).send("Database error: " + err.message);
        });
});

// Edit country route. This route will render the editCountry page with the country's information pre-filled in the form.
app.get("/editCountry/:country_id", requireLogin, (req, res) => {
    knex.select().from("country")
        .where("country_id", req.params.country_id)
        .first()
        .then(countries => {
            if (!countries) {
                res.status(404).send("Country not found");
            } else {
                res.render("editCountry", { country: countries });
            }
        })
        .catch(err => {
            console.log(err);
            res.status(500).send("Database error: " + err.message);
        });
});

app.post("/editCountry/:country_id", requireLogin, (req, res) => {
    knex.update({
        country_name: req.body.country_name,
        popular_site: req.body.popular_site,
        capital: req.body.capital,
        population: req.body.population,
        visited: req.body.visited === "T" ? "T" : "F"
    }).into("country")
    .where("country_id", req.params.country_id)
    .then(() => {
        res.redirect("/countries");
    })
    .catch(err => {
        console.log(err);
        res.status(500).send("Database error: " + err.message);
    })
});

// Logout route. A trick to logging out is destroying the session. Then redirect to the home page.
app.get("/logout", (req, res) => {
    req.session.destroy(err => {
        if (err) {
            console.log(err);
            res.status(500).send("Database error: " + err.message);
        } else {
            res.redirect("/");
        }
    });
});

app.listen(port, () => console.log("The server is listening for a client."));