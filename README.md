# FINTRACK — Personal Finance Management Web Application

**Track Smart. Spend Wisely. Save Better.**

FINTRACK is a complete, full-stack Personal Finance Management platform designed for college students, working professionals, individuals, and small-budget households. Built around Indian Rupees (`INR ₹`) by default, FINTRACK connects a responsive React + Tailwind CSS + Framer Motion frontend to a Flask + SQLAlchemy + SQLite REST API backend.

---

## Core Features

- **Landing Experience**: Modern FinTech landing page with interactive preview graphics, features showcase, 3-step onboarding walkthrough, about & privacy overview, and light/dark mode support.
- **Secure Authentication & Data Isolation**: Registration, login, logout (with server-side token revocation), password strength validation, email format validation, duplicate-email prevention, Werkzeug password hashing, and strict user-level data isolation across every API endpoint.
- **Live Financial Overview**: Dynamic KPI summary cards (`Total Balance`, `Total Income`, `Total Expenses`, `Monthly Savings`) with animated counters and previous-month comparisons calculated directly from SQLite database records.
- **Income & Expense Management**: Add, edit, view, delete (with confirmation dialog), search, filter (date range, category, type), and sort (date, amount) transactions across Indian payment methods (`UPI`, `Debit Card`, `Credit Card`, `Net Banking`, `Cash`, `Wallet`, `Bank Transfer`).
- **Smart Budget Management**: Set Overall Monthly and Category-wise budgets, track real-time spending utilization with animated progress bars, and trigger automated notifications when spending crosses **75%**, **90%**, and **100%**.
- **Interactive Analytics Suite (Recharts)**:
  - Category-wise Expense Distribution (**Pie Chart**)
  - Income vs Expenses (**Bar Chart**)
  - Spending Trends (**Line Chart**)
  - Running Balance & Net Savings Trends (**Area Chart**)
  - Filterable by `Last 7 Days`, `Last 30 Days`, `Last 6 Months`, `This Year`, and `Custom Date Range`.
- **Financial Reports & CSV Export**: Daily, weekly, monthly, yearly, and custom period financial summaries showing Total Income, Total Expenses, Net Savings, Most Expensive Category, and Category Breakdown—plus safe, formula-injection-protected **CSV export** of filtered transactions.
- **Notifications & Preferences**: In-app notification bell with unread indicator, mark-as-read / mark-all-as-read actions, profile updates, password changes, theme toggle (`Dark` / `Light`), and currency display preference (`INR ₹` default).
- **FIN-G AI Action Assistant (OpenRouter)**: Built-in floating AI assistant (`"Just Ask. FIN-G Gets It Done."`) powered by OpenRouter (`OPENROUTER_MODEL`, e.g., `nvidia/nemotron-3-ultra-550b-a55b:free`) through whitelisted backend tools, supporting natural English, Hindi, and Hinglish commands to add/edit/delete/search transactions, manage monthly & category budgets, filter/refresh dashboard views, speak commands via browser Web Speech API (`SpeechRecognition`), and confirm all database mutations via interactive preview cards before execution.
- **Accessibility & Motion**: Built with Framer Motion and `<MotionConfig reducedMotion="user">` to respect `prefers-reduced-motion` preferences, plus mobile-first responsive layouts across desktop, laptop, tablet, and phone screens.

---

## Technology Stack

- **Frontend**: React 18, Vite, Tailwind CSS, Framer Motion, Lucide React, Recharts, React Router DOM
- **Backend**: Python 3, Flask, Flask-SQLAlchemy, Flask-CORS, Werkzeug, python-dotenv, itsdangerous
- **Database**: SQLite (`backend/instance/fintrack.db`)

---

## Project Structure

```text
FINTRACK/
├── frontend/
│   ├── public/
│   │   └── favicon.svg
│   ├── src/
│   │   ├── charts/              # Pie, Bar, Line, Area Recharts visualizations
│   │   ├── components/          # Modals, forms, cards, protected routes, UI primitives
│   │   ├── context/             # Auth, Theme, Toast, Notification contexts
│   │   ├── hooks/               # Custom hooks (useDebounce)
│   │   ├── layouts/             # Responsive DashboardLayout (sidebar + topbar)
│   │   ├── pages/               # Landing, Login, Register, Overview, Transactions, Budgets, Analytics, Reports, Settings
│   │   ├── services/            # Centralized API client (api.js)
│   │   ├── utils/               # Category definitions and INR/date formatters
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── package.json
│   └── vite.config.js           # Includes /api proxy to Flask (:5000)
│
├── backend/
│   ├── app/
│   │   ├── models/              # User, Transaction, Budget, Notification, RevokedToken
│   │   ├── routes/              # auth, transactions, budgets, analytics, reports, profile, notifications
│   │   ├── services/            # auth_service, budget_service, analytics_service, report_service
│   │   ├── utils/               # constants and input/CSV validators
│   │   ├── extensions.py
│   │   └── __init__.py
│   ├── tests/
│   │   └── test_api.py          # Pytest integration suite
│   ├── config.py
│   ├── pytest.ini
│   ├── requirements.txt
│   └── run.py
│
├── .env.example
├── .gitignore
└── README.md
```

---

## Setup & Installation

### 1. Configure Environment Variables

Copy `.env.example` into `backend/.env` (or project root `.env`) and set a strong `SECRET_KEY`:

```bash
cp .env.example backend/.env
```

> In development mode, if `SECRET_KEY` is omitted from `.env`, FINTRACK automatically generates a local cryptographic secret in `backend/instance/.dev_secret`. In production (`FLASK_ENV=production`), `SECRET_KEY` must be set explicitly.

### 2. Backend Setup (Flask + SQLite)

#### Windows (PowerShell)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
.\.venv\Scripts\python.exe run.py
```

#### macOS / Linux
```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python run.py
```

The Flask API server runs on `http://127.0.0.1:5000` and automatically initializes the SQLite tables on startup.

### 3. Frontend Setup (React + Vite)

Open a second terminal in the project root:

```bash
cd frontend
npm install
npm run dev
```

The Vite development server runs on `http://localhost:5173` and proxies `/api/*` requests directly to `http://127.0.0.1:5000`.

---

## Running Tests

### Backend API & Database Tests
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

### Frontend Production Build Check
```bash
cd frontend
npm run build
```

---

## REST API Endpoints

| Module | Endpoints |
| :--- | :--- |
| **Auth** | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` |
| **Transactions** | `GET /api/transactions`, `POST /api/transactions`, `PUT /api/transactions/<id>`, `DELETE /api/transactions/<id>` |
| **Budgets** | `GET /api/budgets`, `POST /api/budgets`, `PUT /api/budgets/<id>`, `DELETE /api/budgets/<id>` |
| **Analytics** | `GET /api/analytics/summary`, `GET /api/analytics/categories`, `GET /api/analytics/monthly` |
| **Reports** | `GET /api/reports/summary`, `GET /api/reports/export` |
| **Profile** | `GET /api/profile`, `PUT /api/profile`, `POST /api/profile/change-password` |
| **Notifications** | `GET /api/notifications`, `PUT /api/notifications/<id>/read`, `PUT /api/notifications/read-all` |
| **FIN-G AI Assistant** | `POST /api/fin-g/chat`, `POST /api/fin-g/actions/<id>/confirm`, `POST /api/fin-g/actions/<id>/cancel`, `GET /api/fin-g/sessions`, `GET /api/fin-g/sessions/<id>`, `DELETE /api/fin-g/sessions/<id>` |
| **Health** | `GET /api/health` |

---

## Privacy Notice

FINTRACK stores financial transactions and budgets entered manually by the user inside their private account database. It does not connect to external banks or collect banking credentials.
