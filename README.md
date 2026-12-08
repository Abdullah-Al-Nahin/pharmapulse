# PharmaPulse — Pharmacy Operations ERP & POS System

**Live Deployment:** [https://pharmapulse-pi.vercel.app](https://pharmapulse-pi.vercel.app)  
**Engineering Case Study:** [Quantum Software Labs — PharmaPulse ERP & POS](https://quantumsoftwarelabs.dev/work/pharmapulse-erp-pos)

**PharmaPulse** is a full-stack enterprise **Pharmacy Operations ERP and Point-of-Sale (POS)** monorepo engineered by **[Quantum Software Labs](https://quantumsoftwarelabs.dev)** for real-time medicine inventory control, **FEFO (First-Expired, First-Out)** batch tracking, spreadsheet-speed purchase inward, and supplier payable management.

---

## Core Modules

- **POS Billing & Rapid Checkout:** Keyboard-driven smart medicine search (`F2`), instant cart management, `F10` checkout workflow, and automatic real-time stock deduction.
- **FEFO Inventory Engine:** Batch-level expiration tracking, automated First-Expired-First-Out stock allocation, and low-stock threshold alerts.
- **Excel-Style Chalan Inward:** High-speed spreadsheet grid for bulk medicine batch entry (manufacturing/expiry dates, MRP, purchase cost, and quantities) synced directly to inventory.
- **Supplier Ledger & Payables:** Pharmaceutical vendor management, purchase order linking, and payable balance tracking.
- **Internationalization & Analytics:** Interactive sales/stock charts (`Recharts`) and multi-language readiness (`i18next`).

---

## Architecture & Tech Stack

- **Monorepo Workspaces:** `frontend/` + `backend/`
- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS v4, Recharts, Lucide Icons, Axios
- **Backend:** Node.js, Express, TypeScript, Prisma ORM, PostgreSQL, Zod schema validation, Helmet
- **Testing & Deployment:** Playwright End-to-End (E2E) test suite, Vercel (Frontend) & Render/Cloud Postgres

---

## Local Development

```bash
# Install dependencies across both workspaces
npm run install:all

# Start backend API and frontend dev server
npm run dev:backend
npm run dev:frontend
```

---

## Engineering & Studio

Architected by **[Abdullah Al Nahin](https://quantumsoftwarelabs.dev/team/abdullah-al-nahin)** at **[Quantum Software Labs](https://quantumsoftwarelabs.dev)** — Custom Enterprise Software, AI Automation & Cloud Systems Studio ([Portfolio](https://abdullah-al-nahin.github.io)).
