# بگویار (BegooYar)

**Anonymous Message Sharing Platform**

A minimalist, Persian-first anonymous messaging app.

---

## 🌟 Features

- **Totally Anonymous Posting** - No accounts, just vibes
- **Replies & Threading** - Real conversation energy
- **Live Search** + **Date Filtering**
- **View Counter** on messages
- **Smart Censorship** - Blocks toxicity (terrorism, slurs, etc.)
- **Beautiful Glassmorphism UI** - Dark/Light toggle with custom favicon
- **Infinite Scroll** + Load More
- **Rate Limiting** - No spam, eh?
- **Mobile Responsive** - Works smooth on your phone

---

## 🛠️ Tech Stack

- **Frontend**: Vanilla HTML5, CSS3 (custom glass design), JavaScript (BegooYar class)
- **Backend**: Node.js HTTP handler (local server or Vercel Function)
- **Database**: SQLite through libSQL (local file or Turso)
- **Fonts**: IRANSansX (proper Persian support)
- **No bloat** - One dependency, pure power

---

## 📂 Project Structure

```bash
begoo_yar/
├── api/
│   └── index.js           # Vercel entry point
├── public/
│   ├── index.html
│   ├── style.css          # Glassmorphism magic
│   ├── app.js             # Main frontend logic
│   └── fonts/             # IRANSansX
├── server/
│   ├── server.js          # HTTP + API
│   ├── database.js        # SQLite queries
│   ├── messages.json      # Seed data for an empty database
│   └── forbidden.json     # Censorship list
├── .gitignore
├── package.json
├── vercel.json
└── README.md
```

---

## 🚀 Quick Start

```bash
# 1. Clone or go to project folder
cd begooyar

# 2. Install
npm install

# 3. Run it
npm run dev
# or
npm start
```

Open http://localhost:8000 and done. Simple as that, buddy.

---

## ☁️ Deploy on Vercel

1. Add Turso Cloud from the project's Storage tab and connect it.
2. Check that `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` are set.
3. Push to the main branch.

---

## 📡 API Endpoints

- GET /api/messages - Latest messages (paginated)
- POST /api/message - Post new message
- POST /api/reply - Reply to message
- GET /api/search?q=... - Search
- GET /api/date?day=YYYY-MM-DD - Filter by date
- POST /api/view - Increment view count
- GET /api/stats - Totals for messages, replies, views and authors

---

## 🎨 Design Philosophy

Clean. Glass. Persian-first. Built like a Jedi lightsaber - elegant, focused, and powerful. Dark mode feels like Mustafar at night, light mode like a snowy Toronto morning 🍁

---

## 🔒 Security & Moderation

- **Rate limiting** (3s cooldown, per server instance)
- **XSS protection**
- **Forbidden words auto-censor**
- **Parameterized SQL queries**

---

## 🚧 Future Ideas

- Add user-flagging system
- Image upload (with limits)
- Export messages as PDF
- Docker support

---

Made in 2026 For the people who just wanna speak freely...
