import express from "express";
import { createServer as createViteServer } from "vite";
import Database from "better-sqlite3";
import path from "path";

const db = new Database("blogs.db");

// Initialize database and handle migrations
db.exec(`
  CREATE TABLE IF NOT EXISTS posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    excerpt TEXT,
    author TEXT DEFAULT 'Anonymous',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`);

// Migration: Add columns if they don't exist
const columns = db.prepare("PRAGMA table_info(posts)").all() as any[];
const columnNames = columns.map(c => c.name);

const missingColumns = [
  { name: 'slug', type: 'TEXT' },
  { name: 'meta_description', type: 'TEXT' },
  { name: 'tags', type: 'TEXT' },
  { name: 'category', type: 'TEXT' },
  { name: 'featured_image', type: 'TEXT' }
];

missingColumns.forEach(col => {
  if (!columnNames.includes(col.name)) {
    db.exec(`ALTER TABLE posts ADD COLUMN ${col.name} ${col.type}`);
  }
});

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Increase limit for large blog posts
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ limit: '10mb', extended: true }));

  // API Routes (Handling both with and without trailing slash)
  app.get(["/api/posts", "/api/posts/"], (req, res) => {
    try {
      const posts = db.prepare("SELECT * FROM posts ORDER BY created_at DESC").all();
      res.json(posts);
    } catch (err) {
      console.error("Fetch error:", err);
      res.status(500).json({ error: "Failed to fetch posts" });
    }
  });

  app.post(["/api/posts", "/api/posts/"], (req, res) => {
    console.log("Received POST request to /api/posts");
    const { 
      title, 
      content, 
      excerpt, 
      author, 
      slug, 
      meta_description, 
      tags, 
      category, 
      featured_image,
      api_key 
    } = req.body;

    // Strict security check
    if (!api_key || api_key !== "vazhikatti2025") {
      console.warn("Unauthorized attempt with key:", api_key);
      return res.status(401).json({ error: "Unauthorized. Please provide valid api_key." });
    }

    if (!title || !content) {
      console.warn("Missing title or content");
      return res.status(400).json({ error: "Title and content are required" });
    }

    const finalExcerpt = excerpt || meta_description || (content.replace(/<[^>]*>/g, '').substring(0, 150) + "...");
    
    try {
      const result = db.prepare(
        `INSERT INTO posts (
          title, slug, content, excerpt, meta_description, tags, category, featured_image, author
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        title, 
        slug || "", 
        content, 
        finalExcerpt, 
        meta_description || "", 
        tags || "", 
        category || "General", 
        featured_image || "", 
        author || "Vazhikatti Team"
      );
      
      const newPost = db.prepare("SELECT * FROM posts WHERE id = ?").get(result.lastInsertRowid);
      console.log("Successfully created post ID:", result.lastInsertRowid);
      res.status(201).json(newPost);
    } catch (err) {
      console.error("Database INSERT error:", err);
      res.status(500).json({ error: "Failed to save post to database" });
    }
  });

  app.delete("/api/posts/:id", (req, res) => {
    db.prepare("DELETE FROM posts WHERE id = ?").run(req.params.id);
    res.status(204).send();
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(process.cwd(), "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(process.cwd(), "dist", "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
