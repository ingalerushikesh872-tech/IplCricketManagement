# IPL Cricket Management System

A React-based IPL Cricket Management System for managing players, teams, and role-based admin/player workflows. The application runs entirely in the browser and stores application data in LocalStorage (no backend server or database required).

## Main features

- Player signup and player login
- Admin login
- Logout and session restoration after refresh
- Role-based access (PLAYER / ADMIN)
- Player directory and player details lookup
- Player create, update, delete, bulk create, and delete-all (admin)
- Team directory and team details lookup
- Team create, update, delete, bulk create, and delete-all (admin)
- Player-to-team assignment and team squad view
- Player profile self-update
- Player and admin dashboards with local counts

## Technology stack

- React
- Vite
- JavaScript
- Browser LocalStorage (Web Crypto for local password hashing)

## Prerequisites

- Node.js
- npm

## Installation

Install frontend dependencies:

```bash
cd IPL_Frontend
npm ci
```

## One-command startup

From the project root:

```bash
npm run dev:all
```

This starts the React/Vite frontend from `IPL_Frontend`.

## Local URL

Open:

`http://localhost:5173`

## Demo admin credentials

- **Admin ID:** `darshan@gmail.com`
- **Password:** `darshan`

These are public demo credentials for local/demo use only. **Do not use these credentials in production.**

## Data storage (LocalStorage)

- Application data is stored in your browser's LocalStorage.
- Data is specific to the browser and device you use.
- Clearing browser site data/LocalStorage will remove local app data for this site. This is a warning only; do not clear browser data during migration or normal use unless you intentionally want to remove local data.

## No backend/database required

This project does not require:

- Java
- Maven
- Spring Boot
- MySQL
- A backend server

## Available frontend scripts

From `IPL_Frontend/package.json`:

- `npm run dev` — start Vite dev server
- `npm run build` — create production build
- `npm run preview` — preview production build

## Tests

Node-based tests are included under `IPL_Frontend/src/__tests__` and can be run from `IPL_Frontend` with:

```bash
node --test "src/__tests__/storageManager.test.js" "src/__tests__/storageInitializer.test.js" "src/__tests__/repositories.test.js" "src/__tests__/domainRules.test.js" "src/__tests__/localServices.test.js" "src/__tests__/authService.test.js"
```
