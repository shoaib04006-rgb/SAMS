# Student Smart Attendance Management System (SSMS Cloud)

A 100% dynamic **Student Smart Attendance Management System** for a **3rd Semester B.Tech CSE** college project — powered by **React + Tailwind CSS** on the frontend and **Supabase (PostgreSQL + Auth + RLS + Edge Functions)** on the backend so all data is stored in the cloud for free and ready for online hosting.

---

## Tech Stack (100% Free Hosting Ready)

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend UI** | **React 18 + Vite + Tailwind CSS v4** | Modern responsive dashboard UI (no Streamlit) |
| **Charts & PDF** | **Recharts + Lucide React + jsPDF** | Analytics charts + instant browser CSV/PDF report generation |
| **Database** | **Supabase PostgreSQL 17** | Normalized tables (`profiles`, `subjects`, `attendance`, `attendance_sessions`, `marks`, `timetable`, `notices`, `assignments`, `assignment_submissions`) |
| **Authentication & Security** | **Supabase Auth + Row Level Security (RLS)** | Per-user isolated accounts (`admin`, `faculty`, `student`) |
| **Serverless Logic** | **Supabase Edge Functions** | `admin-create-user` (instant Admin user creation) & `smart-checkin` (live classroom check-in) |
| **Hosting** | **Vercel / Netlify (Frontend) + Supabase (DB/Auth)** | Zero backend server needed, 100% free tier |

---

## Dynamic Multi-User Design

* **Zero hardcoded dummy students:** Start with a clean dynamic database.
* **First Registered User = Admin:** Registering the very first account via **Create Account** automatically assigns the `admin` role.
* **Per-Student Isolated Data:** Every student you add (or who signs up) gets a unique `auth.users` UUID + `profiles` row, with attendance, marks, SGPA, and assignment submissions stored separately in Supabase Postgres and protected by **RLS**.
* **Instant Login via Admin Panel:** Admin can add new Students, Faculty, or Admins from **Users & Subjects** (`admin-create-user` Edge Function) with instant login enabled.

---

## Run Locally (Windows PowerShell)

```powershell
cd d:\SMS\frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

*(Environment variables are configured in `frontend/.env`; see `frontend/.env.example` for template.)*

---

## Free Cloud Hosting Guide (Vercel)

1. Push this repo (`d:\SMS`) to GitHub (`https://github.com/Shivamcse41/SSMS.git`).
2. Go to [vercel.com](https://vercel.com), import the `SSMS` repository.
3. Set **Root Directory** to `frontend`.
4. Add Environment Variables from `frontend/.env.example`:
   * `VITE_SUPABASE_URL` = `https://tqdbkqhppgibkychjmvw.supabase.co`
   * `VITE_SUPABASE_PUBLISHABLE_KEY` = your Supabase publishable key
5. Click **Deploy** — your Student Smart Attendance System will be live online!

*(Tip: If you want self-registered students to log in immediately without clicking an email confirmation link during your college viva, disable **Confirm email** in Supabase Dashboard -> Authentication -> Providers -> Email.)*
