# MIGRATION_BASELINE — IPL Cricket Management System

**Phase:** 1 — Project Audit / Migration Baseline  
**Audit date:** 2026-12-06  
**Repository:** `C:\CricketManagementSystem`  
**Mode:** Read-only audit. No application code, configuration, dependencies, database data or Git state was changed. No files were deleted. No packages were installed. No changes were staged or committed.

> This document is the Phase 1 deliverable. It replaces a pre-existing untracked draft of `MIGRATION_BASELINE.md` with the verified audit below. It remains an untracked working-tree file.

---

## Table of contents

1. [Original architecture](#1-original-architecture)
2. [Frontend inventory](#2-frontend-inventory)
3. [Backend inventory](#3-backend-inventory)
4. [Database schema and relationships](#4-database-schema-and-relationships)
5. [Complete API endpoint inventory](#5-complete-api-endpoint-inventory)
6. [Authentication flow](#6-authentication-flow)
7. [Feature inventory](#7-feature-inventory)
8. [Existing data and seed records](#8-existing-data-and-seed-records)
9. [LocalStorage architecture proposal](#9-localstorage-architecture-proposal)
10. [Feature migration mapping](#10-feature-migration-mapping)
11. [Risks and migration dependencies](#11-risks-and-migration-dependencies)
12. [Six-phase migration roadmap](#12-six-phase-migration-roadmap)
13. [Git baseline](#13-git-baseline)

---

## 1. Original architecture

### 1.1 Repository layout

The repository is a two-application monorepo with Eclipse project metadata, but no root build/startup configuration:

```text
C:\CricketManagementSystem\
├─ .git\                         Git metadata
├─ .project                      Eclipse project descriptor (name: CricketManagementSystem)
├─ MIGRATION_BASELINE.md         This Phase 1 report (untracked)
├─ IPL_Frontend\                 React 19 + Vite 6 SPA (JavaScript/JSX)
│  ├─ index.html
│  ├─ package.json
│  ├─ package-lock.json
│  ├─ vite.config.js
│  ├─ .gitignore
│  ├─ public\images\             6 JPG banner/hero images
│  └─ src\
│     ├─ main.jsx
│     ├─ App.jsx
│     ├─ api.js                  Central fetch/API facade
│     ├─ index.css               Single global stylesheet (472 lines)
│     ├─ auth\AuthContext.jsx
│     ├─ components\             5 shared components
│     ├─ pages\                  21 page components
│     └─ utils\passwordPolicy.js
└─ IPL_Player\                   Spring Boot monolith (Java 21 + Maven)
   ├─ pom.xml
   ├─ mvnw / mvnw.cmd
   ├─ .mvn\wrapper\maven-wrapper.properties
   ├─ .gitattributes
   ├─ .gitignore
   └─ src\
      ├─ main\java\com\nt\       Controllers, services, repositories, entities, VOs, security, config, exceptions
      ├─ main\resources\application.properties
      └─ test\java\com\nt\       Spring Boot context test + auth/security integration tests
```

There is **no** root `package.json`, root `package-lock.json`, root README, Docker/Compose file, CI workflow, `.env` file, SQL script, migration tool (Flyway/Liquibase) or seed-data script.

### 1.2 Runtime topology (current, as-built)

```text
Browser (React SPA, Vite dev server :5173)
   │
   │  fetch JSON + Bearer JWT
   │  dev proxy: /player-api, /team-api, /admin-api
   ▼
Spring Boot API (:9999)
   │
   │  Spring Data JPA / Hibernate (ddl-auto=update)
   ▼
MySQL database ipldb (localhost:3306)
```

- **Frontend** must be built/run with Node/npm. In dev, Vite proxies API calls to `http://localhost:9999`.
- **Backend** requires Java 21, Maven (wrapper included) and a running MySQL server with an existing `ipldb` database.
- **Auth** is stateless JWT issued by the backend. The browser stores `{token, role, user}` under localStorage key `ipl-session`.
- **Database schema** is created/updated by Hibernate at backend startup; there are no versioned SQL migrations.
- **Images/fonts:** local JPG assets; Google Fonts (Inter, Oswald) loaded from Google CDN.

### 1.3 Declared versions and ports

| Item | Observed value | Source |
|---|---|---|
| Frontend framework | React `^19.1.0`, React DOM `^19.1.0` | `IPL_Frontend/package.json` |
| Frontend router | React Router DOM `^7.6.0` | `IPL_Frontend/package.json` |
| Frontend build | Vite `^6.3.5`, `@vitejs/plugin-react` `^4.5.0` | `IPL_Frontend/package.json` |
| Lockfile-resolved versions | React 19.3.0, React DOM 19.3.0, React Router DOM 7.18.4, Vite 6.4.3, plugin-react 4.7.0 | `package-lock.json` |
| Frontend dev port | 5173 | `vite.config.js` |
| Backend framework | Spring Boot parent `4.1.0` | `IPL_Player/pom.xml` |
| Backend language | Java 21 | `pom.xml` |
| Backend artifact | `com.nit:IPL_Player:0.0.1-SNAPSHOT` | `pom.xml` |
| Backend base package | `com.nt` | Java sources |
| Backend port | 9999 | `application.properties` |
| Database | MySQL, `jdbc:mysql://localhost:3306/ipldb` | `application.properties` |
| JWT lifetime | 86,400,000 ms (24 hours) | `application.properties` |
| Local Node/npm | Node v26.14.0, npm 12.2.3 | Audit environment |

### 1.4 Current startup reality

- The requested final command `npm run dev:all` **does not currently work** because there is no root `package.json`. Running it produced:
  `npm error enoent Could not read package.json: ... C:\CricketManagementSystem\package.json`.
- `IPL_Frontend/node_modules` **does not exist**, so the frontend dependencies are not installed. `npm run dev` cannot start until `npm install` is run in `IPL_Frontend`.
- `IPL_Frontend/package.json` has only `dev`, `build`, `preview`; it has **no** `dev:all` script.
- The current app also needs the backend on port 9999 and MySQL `ipldb` to be useful.
- Target state after migration: `npm run dev:all` from the repository root starts only the Vite frontend on `http://localhost:5173`, with no Java, Maven, Spring Boot or database requirement.

---

## 2. Frontend inventory

### 2.1 Entry point and application shell

- `index.html` → `/src/main.jsx`.
- `main.jsx` mounts `<App />` inside `<BrowserRouter>` and `<AuthProvider>`, under React `StrictMode`, and imports the single global stylesheet.
- `App.jsx` defines all routes with React Router 7. There is no lazy loading, code splitting, error boundary, 404 page or catch-all route.

### 2.2 Complete route and page inventory (21 routes / 21 page components)

| # | Route | Component | Layout | Allowed role | Purpose | API calls |
|---|---|---|---|---|---|---|
| 1 | `/` | `Home` | `PublicLayout` | Public / any session | Landing page, hero, CTA | none |
| 2 | `/login` | `Login` | `PublicLayout` | Public | Player login | `POST /player-api/auth/login` |
| 3 | `/signup` | `Signup` | `PublicLayout` | Public | Player self-registration | `POST /player-api/auth/register`; `GET /team-api/findAll` (TeamSelect) |
| 4 | `/admin/login` | `AdminLogin` | `PublicLayout` | Public | Admin login | `POST /admin-api/auth/login` |
| 5 | `/dashboard` | `Dashboard` | `Layout` + `ProtectedRoute` | PLAYER | Player dashboard | `GET /player-api/findAll`, `GET /team-api/findAll` |
| 6 | `/profile` | `Profile` | `Layout` + `ProtectedRoute` | PLAYER | Edit own player record | `PUT /player-api/update`; `GET /team-api/findAll` (TeamSelect) |
| 7 | `/admin` | `AdminDashboard` | `Layout` + `ProtectedRoute` | ADMIN | Admin console | `GET /player-api/findAll`, `GET /team-api/findAll` |
| 8 | `/players` | `AllPlayers` | `Layout` + `ProtectedRoute` | PLAYER, ADMIN | Player directory + client-side filter | `GET /player-api/findAll` |
| 9 | `/players/find` | `FindPlayer` | `Layout` + `ProtectedRoute` | PLAYER, ADMIN | Find one player by ID; supports `?id=` | `GET /player-api/find/{id}` |
| 10 | `/teams` | `AllTeams` | `Layout` + `ProtectedRoute` | PLAYER, ADMIN | Team directory | `GET /team-api/findAll` |
| 11 | `/teams/find` | `FindTeam` | `Layout` + `ProtectedRoute` | PLAYER, ADMIN | Find one team + squad; supports `?id=` | `GET /team-api/find/{id}`, `GET /player-api/findAll` |
| 12 | `/players/register` | `RegisterPlayer` | `Layout` + `ProtectedRoute` | ADMIN | Create one player | `POST /player-api/register`; team list |
| 13 | `/players/register-all` | `RegisterPlayers` | `Layout` + `ProtectedRoute` | ADMIN | Bulk create players | `POST /player-api/registerAll`; team list |
| 14 | `/players/update` | `UpdatePlayer` | `Layout` + `ProtectedRoute` | ADMIN | Load/edit player; supports `?id=` | `GET /player-api/find/{id}`, `PUT /player-api/update`; team list |
| 15 | `/players/delete` | `DeletePlayer` | `Layout` + `ProtectedRoute` | ADMIN | Preview/delete one player; supports `?id=` | `GET /player-api/find/{id}`, `DELETE /player-api/delete/{id}` |
| 16 | `/players/delete-all` | `DeleteAllPlayers` | `Layout` + `ProtectedRoute` | ADMIN | Delete all players | `DELETE /player-api/deleteAll` |
| 17 | `/teams/register` | `RegisterTeam` | `Layout` + `ProtectedRoute` | ADMIN | Create one team | `POST /team-api/register` |
| 18 | `/teams/register-all` | `RegisterTeams` | `Layout` + `ProtectedRoute` | ADMIN | Bulk create teams | `POST /team-api/registerAll` |
| 19 | `/teams/update` | `UpdateTeam` | `Layout` + `ProtectedRoute` | ADMIN | Load/edit team; supports `?id=` | `GET /team-api/find/{id}`, `PUT /team-api/updateTeam` |
| 20 | `/teams/delete` | `DeleteTeam` | `Layout` + `ProtectedRoute` | ADMIN | Preview/delete one team; supports `?id=` | `GET /team-api/find/{id}`, `DELETE /team-api/delete/{id}` |
| 21 | `/teams/delete-all` | `DeleteAllTeams` | `Layout` + `ProtectedRoute` | ADMIN | Delete all teams | `DELETE /team-api/deleteAll` |

`App.jsx` wraps each protected page in a local `Guard` component that delegates to `ProtectedRoute` with a role list. The outer protected route uses `<ProtectedRoute><Layout /></ProtectedRoute>` without roles, so authentication is required before the shell renders; per-page guards then enforce roles.

### 2.3 Shared components

| Component | Responsibility |
|---|---|
| `components/Layout.jsx` | Authenticated shell: sidebar brand, "Account" links (Landing, role home, My profile), "Directory" read links, admin-only Players/Teams write link groups, signed-in user chip, logout button, section banner image chosen by pathname (`/teams*`, `/players*`, otherwise dashboard image), `<Outlet />`. |
| `components/PublicLayout.jsx` | Public header with brand, player/admin-aware links, dashboard/admin console shortcut and logout, `<Outlet />`. |
| `components/ProtectedRoute.jsx` | Redirects unauthenticated users to `/login` with `state.from`; redirects authenticated users without an allowed role to `/admin` (ADMIN) or `/dashboard` (PLAYER). |
| `components/Message.jsx` | Renders either a red error paragraph or green success paragraph; no message when both empty. |
| `components/TeamSelect.jsx` | Loads `teamApi.findAll()` on mount, renders a `<select>` of `teamName · #teamId` options, optional "Unassigned" empty option, and a hint if loading teams fails. |

### 2.4 Navigation and user workflows

**Public navigation**
- Brand always links to `/`.
- Logged out: "Log in" and "Sign up".
- Logged in as player: display name, "Dashboard", "Log out".
- Logged in as admin: display name, "Admin console", "Log out".
- Landing CTA depends only on `player`; an admin on `/` still sees "Log in" / "Sign up" CTAs because `Home` reads `player` (not `user`). The public header still shows the admin shortcut/logout. This is existing behavior.

**Authenticated navigation**
- Sidebar "Account": Landing; player sees Dashboard and My profile; admin sees Admin console.
- Sidebar "Directory": All players, Find player, All teams, Find team (both roles).
- Sidebar admin-only "Players": Register player, Register many, Update player, Delete player, Delete all.
- Sidebar admin-only "Teams": Register team, Register many, Update team, Delete team, Delete all.
- Sidebar user chip shows display name (`playerName` or `name`), email, role and a Log out button.

**Route-guard workflow**
- Unauthenticated access to a protected URL redirects to `/login`, setting `state.from`; however, `Login` always navigates to `/dashboard` after success and ignores `state.from`.
- Role mismatch redirects to the role home (`/admin` for ADMIN, `/dashboard` for PLAYER).
- Public routes remain reachable while logged in.

**Common CRUD workflows**
- Admin creates players/teams from dedicated pages; writes are not performed inline from directories.
- Directories link to `/players/find?id=...`, `/players/update?id=...`, `/players/delete?id=...` (and equivalents for teams) for admins.
- Delete pages load a preview by ID, then use `window.confirm(...)` before deleting.
- Delete-all pages use `window.confirm(...)` directly on submit.
- Bulk pages start with two rows, allow add/remove (minimum one row), and submit the full array in one request.
- Find/update/delete pages accept an `id` query parameter and auto-load on mount.

### 2.5 Forms and validation

Validation is split between native HTML validation, one shared client-side password utility, and backend rules. There is no form library and no schema validation library.

| Form/page | Required fields | Optional fields | Client validation / behavior |
|---|---|---|---|
| Login | email, password | — | HTML `required`, `type=email`; email trimmed before submit. |
| Signup | playerName, email, password, playerRole, jerseyNo, age | teamId | HTML `required`; password minLength 8 + full policy via `validatePassword`; jersey/age converted with `Number()`; role fixed to four select options; team sent as `{team:{teamId}}` only when selected. |
| Admin login | email, password | — | HTML `required`, `type=email`; email trimmed. |
| Profile | playerName, email, jerseyNo, age | password, teamId | HTML `required`; optional password validated with full policy when non-empty; team sent only when selected; `updateUser(saved)` refreshes cached session user without changing token. |
| Register player | playerName, jerseyNo, age | playerRole, email, password, teamId | HTML `required`; optional password validated with full policy; optional email/password allow creating a login-capable player; reset button clears form. |
| Bulk register players | playerName, jerseyNo, age per row | playerRole, teamId per row | HTML `required`; no email/password fields; dynamic rows, removable down to one; no per-row password validation. |
| Update player | playerId, playerName, jerseyNo, age | playerRole, email, password, teamId | Load button fetches by ID; optional password validated with full policy; no client-side email-uniqueness check. |
| Delete player | playerId | — | Preview button loads player; `window.confirm` before delete. |
| Delete all players | — | — | `window.confirm` before delete. |
| Register team | teamName, teamOwner, teamCaptain | — | HTML `required`; reset button. |
| Bulk register teams | teamName, teamOwner, teamCaptain per row | — | HTML `required`; dynamic rows, removable down to one. |
| Update team | teamId, teamName, teamOwner, teamCaptain | — | Load button fetches by ID. |
| Delete team | teamId | — | Preview + `window.confirm`. |
| Delete all teams | — | — | `window.confirm` before delete. |

**Password policy** (`src/utils/passwordPolicy.js`, mirrored from backend):
- Required; 8–72 characters; at least one uppercase, one lowercase, one digit and one special character.
- The file comment explicitly notes the server is the source of truth; the client copy is for instant feedback.

**Important current behavior:** selecting "Unassigned" in `Profile`/`UpdatePlayer` does **not** clear an existing team. Those pages omit `team` from the request when no team is selected, and the backend leaves the existing team unchanged. The same applies to email if left blank in admin forms. This behavior must be preserved unless a later, approved phase changes it.

### 2.6 API integration and Axios usage

- **No Axios.** All HTTP calls use the native `fetch` API through `src/api.js`.
- `API_BASE = import.meta.env.VITE_API_BASE || ''`. With no env var, requests are relative and handled by the Vite dev proxy.
- `api(path, {method, body, auth})`:
  - Adds `Content-Type: application/json` when a body exists.
  - Adds `Authorization: Bearer <token>` for authenticated calls, using the in-memory token or falling back to the token persisted in `ipl-session`.
  - Parses response text as JSON when possible, otherwise keeps the string.
  - Throws `ApiError(message, status)` for non-2xx; `readMessage` supports string responses or `{message|error}` objects.
  - On HTTP 401 for an authenticated call, invokes the registered unauthorized handler (which clears the session).
  - Network failure produces `ApiError('Cannot reach the server. Is the backend running?', 0)`.
- API modules and methods:
  - `playerApi`: `signup`, `login` (both `auth:false`), `register`, `registerAll`, `find`, `findAll`, `update`, `remove`, `removeAll`.
  - `adminApi`: `login` (`auth:false`).
  - `teamApi`: `register`, `registerAll`, `find`, `findAll` (`auth:false`), `update`, `remove`, `removeAll`.
- `setAuthToken()` and `setUnauthorizedHandler()` are exported for `AuthContext`.
- `SESSION_STORAGE_KEY = 'ipl-session'`.

### 2.7 Frontend authentication and authorization

`auth/AuthContext.jsx`:
- State shape: `session = {token, role, user}` or `null`.
- On load, reads `ipl-session`, requires both `token` and `user`, normalizes role to `ADMIN` or `PLAYER`.
- `login(payload)` requires `payload.token`, normalizes role, stores `{token, role, user: payload}` in state and localStorage.
- `updateUser(patch)` merges a fresh principal into `user` while preserving the token; used after profile save because profile responses do not issue a new token.
- `logout()` clears state and removes `ipl-session`.
- Registers a 401 handler that clears session/localStorage.
- Exposes `session`, `user`, `player` (PLAYER only), `admin` (ADMIN only), `token`, `role`, `isAuthenticated`, `isPlayer`, `isAdmin`, `login`, `updateUser`, `logout`.
- Frontend authorization is UI-level only: route guards and conditional links. There is no client-side signature validation of the JWT.

### 2.8 CRUD operations exposed by the UI

| Entity | Create | Read | Update | Delete |
|---|---|---|---|---|
| Player | Signup; admin single register; admin bulk register | Dashboard/list/find/team squad/profile | Self profile; admin update by ID | Admin single; admin delete-all |
| Team | Admin single register; admin bulk register | Directory/find/dashboard franchise cards/team dropdown | Admin update by ID | Admin single (unassigns players); admin delete-all (unassigns all players) |
| Admin | Backend startup seeder only (no UI) | Login response | None | None |
| Session | Login/signup | Restore on load | Profile refresh of cached user | Logout / 401 |

### 2.9 Dashboards, statistics and reports

- **Player dashboard:** computes squad size (all players), franchise count (all teams), unassigned player count (players with no `team.teamId`), and franchise cards with owner, captain, squad count and the first 6 squad members. No charts, exports or date filters.
- **Admin dashboard:** computes total players, total franchises and unassigned players; renders links to all admin write operations and all read-only views.
- **No dedicated reports module exists.** No match, tournament, scoring, standings, auction, payment, notification or media modules exist in source.

### 2.10 UI libraries, styling and static assets

- **No UI component library, CSS framework, state-management library, form library or chart library.**
- Styling is one hand-written global stylesheet (`src/index.css`, 472 lines) using CSS variables, custom dark/crimson theme, responsive grid utilities, animations (ken-burns, fade-up, scan, orbs) and custom classes.
- Fonts: Google Fonts `Inter` and `Oswald` via `<link>` tags in `index.html` (external network dependency).
- Images in `public/images/`: `dashboard-night.jpg`, `hero-stadium.jpg`, `login-pitch.jpg`, `players-action.jpg`, `signup-crowd.jpg`, `teams-banner.jpg`.
- No icon library; text/CSS only.

### 2.11 Environment variables and Vite configuration

`vite.config.js`:
- React plugin.
- Dev server port **5173**.
- File-watch polling enabled; `public/images/**` ignored by the watcher.
- Dev proxy: `/player-api`, `/team-api`, `/admin-api` → `http://localhost:9999`.

Environment:
- `VITE_API_BASE` is the only frontend environment variable read by source.
- No `.env`, `.env.local`, `.env.development` or similar files exist.
- No base path, build output customization, alias configuration or proxy rewrite.

### 2.12 Additional frontend observations

- No pagination; directories render all records.
- Search/filter is entirely client-side (`AllPlayers` matches name, email, role, team name and player ID).
- No sorting controls; display order follows the backend response order.
- Some pages expose raw API concepts in UI copy (e.g., "Full PLAYER table", "POST /team-api/registerAll", "PLAYER row"), which must be preserved as-is.
- No 404 route; unknown URLs render only the layout/outlet with no page content.
- No loading skeletons; simple loading text.
- No frontend test framework, test files or lint/format configuration.
- Source text is valid UTF-8; no mojibake/replacement characters were found.

---

## 3. Backend inventory

### 3.1 Framework, language and build

| Item | Value |
|---|---|
| Framework | Spring Boot `4.1.0` (parent) |
| Language | Java 21 |
| Build | Maven; wrapper `mvnw`/`mvnw.cmd`; Maven wrapper distribution 3.9.16 |
| Group/artifact | `com.nit` / `IPL_Player` |
| Version | `0.0.1-SNAPSHOT` |
| Main class | `com.nt.IplPlayerApplication` |
| Server port | 9999 |
| Application name | `ipl-backend` |

### 3.2 Dependencies (`pom.xml`)

- `spring-boot-starter-webmvc`
- `spring-boot-starter-data-jpa`
- `spring-boot-starter-security`
- `spring-boot-starter-actuator`
- `mysql-connector-j` (runtime)
- `lombok` (optional/compile-time)
- `spring-security-crypto`
- `jjwt-api`, `jjwt-impl`, `jjwt-jackson` 0.12.5
- Tests: `spring-boot-starter-test`, `spring-boot-starter-webmvc-test`, `spring-boot-starter-data-jpa-test`, `spring-boot-starter-actuator-test`, `spring-security-test`

The use of `spring-boot-starter-webmvc` and Jackson 3 imports (`tools.jackson.databind.ObjectMapper`) is consistent with the declared Spring Boot 4.x line.

### 3.3 Package structure (`com.nt`)

```text
com.nt
├─ IplPlayerApplication.java
├─ config\        SecurityConfig, CorsConfig, AdminSeeder
├─ controller\    PlayerRestController, TeamController, AdminAuthController
├─ entity\        Player, Team, Admin
├─ exception\     PlayerGlobalException + 5 domain exceptions
├─ repository\    IPlayerRepository, ITeamRepository, IAdminRepository
├─ security\      JwtService, JwtAuthenticationFilter, AuthenticatedUser, PasswordPolicy
├─ service\       IPlayerService/Impl, ITeamService/Impl, IAdminService/Impl
└─ vo\            PlayerVo, TeamVo, AdminVo, LoginRequest, ApiError
```

### 3.4 Controllers and REST surface

Three REST controllers expose a total of **17 application endpoints** (full details in Section 5):

| Controller | Base path | Endpoints |
|---|---|---|
| `PlayerRestController` | `/player-api` | signup, login, register, registerAll, find/{id}, findAll, update, delete/{id}, deleteAll |
| `TeamController` | `/team-api` | find/{id}, register, registerAll, findAll, updateTeam, delete/{id}, deleteAll |
| `AdminAuthController` | `/admin-api` | auth/login |

Plus Spring Boot Actuator endpoints under `/actuator`.

### 3.5 Services and business logic

#### Player service (`IPlayerServiceImpl`)
- Manual `PlayerVo` ↔ `Player` mapping (no MapStruct).
- `registerPlayer`: builds entity, sets `createdBy`/`updatedBy` from OS property `user.name`, hashes password if present, sets email if present, saves. Throws `TeamNotFoundException` for an invalid team ID.
- `registerPlayers`: loops `registerPlayer`; no transaction annotation, so a later failure can leave earlier rows committed (partial bulk insert).
- `findPlayerById`: 404-style `PlayerNotFoundException("Invalid player id")`.
- `getAllPlayers`: maps all entities to VOs.
- `updatePlayerDetails`: requires existing player, copies only non-null fields, sets `updatedBy`, hashes password if present, updates email if present, saves.
- `deletePlayerById`: 404 if missing; deletes; returns `"Player deleted having id: <id>"`.
- `deleteAllPlayers`: `repo.deleteAll()`; returns `"All Players are deleted"`.
- `signup`: requires email; validates password policy; case-insensitive duplicate-email check; builds player; sets email; hashes password with BCrypt; sets audit fields to the email; saves; returns VO with PLAYER role and JWT.
- `login`: null checks; case-insensitive email lookup; BCrypt match; generic invalid-credentials error; returns VO with PLAYER role and JWT.
- Passwords are stored only as BCrypt hashes (never returned by the VO; `password` is write-only).
- `role` and `token` are read-only on `PlayerVo`, so clients cannot inject a role; signup always creates a PLAYER.

#### Team service (`ITeamServiceImpl`)
- `registerTeam`: maps VO to new entity, sets audit fields from OS `user.name`, saves.
- `registerAllTeam`: loops `registerTeam`; no transaction, so bulk insert can be partial.
- `findTeamById`: 404-style `TeamNotFoundException("Team not found with id : <id>")`.
- `getAllTeams`: maps all entities to VOs.
- `updateTeamDetails`: requires existing team, copies non-null fields, sets `updatedBy`, saves.
- `deleteTeamById`: `@Transactional`; loads team, finds players by team ID, nulls each player's team, saves/flushes players, deletes team; returns `"Team deleted successfully with id : <id>"`. Controller returns HTTP 202.
- `deleteAllTeams`: `@Transactional`; loads all players, nulls team, saves/flushes, then `deleteAllInBatch()`; returns `"All teams deleted successfully."`. Controller returns HTTP 202.
- Team responses never include a populated `players` list; squad views are assembled on the frontend from `playerApi.findAll()`.

#### Admin service (`AdminServiceImpl`)
- `login`: null checks; case-insensitive admin email lookup; BCrypt match; generic invalid-credentials error; returns `AdminVo` with `role=ADMIN`, `adminId`, `name`, `email`, JWT (JWT `uid` is null for admins).
- No admin signup, update, delete or list endpoint.
- Initial admin is created by a startup seeder, not by an API.

### 3.6 Entities, DTOs/VOs and repositories

**Entities**
- `Player` (table `PLAYER`)
- `Team` (table `TEAM`)
- `Admin` (table `ADMIN`)

**DTOs/VOs**
- `PlayerVo`: `playerId`, `playerName`, `playerRole`, `jerseyNo`, `age`, `email`, write-only `password`, nested `TeamVo team`, read-only `role`, read-only `token`.
- `TeamVo`: `teamId`, `teamName`, `teamOwner`, `teamCaptain`, `List<PlayerVo> players` (never populated by the current service).
- `AdminVo`: `adminId`, `name`, `email`, read-only `role`, read-only `token`.
- `LoginRequest`: `email`, `password`.
- `ApiError`: `message`.

**Repositories**
- `IPlayerRepository extends JpaRepository<Player, Integer>`:
  - `findByEmailIgnoreCase(String)`
  - `existsByEmailIgnoreCase(String)`
  - `findByTeam_TeamId(Integer)`
- `ITeamRepository extends JpaRepository<Team, Integer>`: no custom methods.
- `IAdminRepository extends JpaRepository<Admin, Long>`:
  - `findByEmailIgnoreCase(String)`
  - `existsByEmailIgnoreCase(String)`

### 3.7 Security, authentication and authorization

`SecurityConfig`:
- Stateless sessions (`SessionCreationPolicy.STATELESS`).
- CSRF disabled, form login disabled, HTTP Basic disabled, logout disabled.
- CORS enabled with allowed origin pattern `http://localhost:*`, methods GET/POST/PUT/DELETE/OPTIONS/PATCH, all headers, credentials allowed.
- Custom JSON 401 (`"Authentication required"`) and 403 (`"You do not have permission to perform this action"`) handlers.
- Filters: `JwtAuthenticationFilter` before `UsernamePasswordAuthenticationFilter`.
- BCrypt `PasswordEncoder` bean.

`CorsConfig` duplicates CORS rules via a `WebMvcConfigurer` (in addition to the security CORS bean).

`JwtService`:
- HMAC-SHA key from `app.jwt.secret` (environment `IPL_JWT_SECRET`, local default in properties).
- Rejects secrets shorter than 32 bytes.
- Token claims: subject = email, `uid` = player ID (null for admin), `role` = `ROLE_PLAYER`/`ROLE_ADMIN`, issued-at, expiration (24h).
- HS256 signing; `parse()` validates signature and expiry.

`JwtAuthenticationFilter`:
- Reads `Authorization: Bearer ...`.
- Parses token, builds `AuthenticatedUser(uid, email, role)` principal and a single `SimpleGrantedAuthority(role)`.
- On invalid/expired token, clears the security context and continues; protected endpoints then return 401.

`AuthenticatedUser`:
- Immutable principal with `uid`, `email`, `role`.

Authorization matrix (backend):
- Public: `POST /player-api/auth/register`, `POST /player-api/auth/login`, `POST /admin-api/auth/login`, `GET /team-api/findAll`, `GET /team-api/find/**`, actuator health/info, all OPTIONS.
- ADMIN only: player single/bulk register; player delete/delete-all; team single/bulk register; team update; team delete/delete-all.
- PLAYER or ADMIN: all `GET /player-api/**`; `PUT /player-api/update`.
- All other requests: authenticated.
- Ownership rule: a PLAYER may update only the player whose `playerId` equals the JWT `uid`; ADMIN may update any player. Violations produce 403.

`AdminSeeder`:
- `CommandLineRunner`; reads `app.admin.email` and `app.admin.password`.
- Skips if either is blank; skips if an admin with that email already exists.
- Creates `Administrator` with BCrypt-hashed password.
- Does not update an existing admin when the configured password changes.
- Does not enforce the password policy (current seed password is only 7 characters).

### 3.8 Validation and exception handling

- No Jakarta Bean Validation annotations (`@Valid`, `@NotNull`, `@Size`, etc.) were found.
- Validation is manual and partial:
  - Login null checks.
  - Signup requires email and applies `PasswordPolicy`.
  - Signup checks duplicate email case-insensitively.
  - Player create/update hash passwords only when provided and apply policy then.
  - Player create/update do **not** pre-check duplicate emails; they rely on the database unique constraint, which would surface as a generic 500 rather than 409.
  - No explicit max-length validation before persistence; `@Column(length=...)` constraints are database-level.
  - Required player/team fields are enforced by Lombok `@NonNull` in some constructors/setters and by DB expectations, but not consistently with user-friendly errors.
- `PlayerGlobalException` (`@RestControllerAdvice`) maps:
  - `PlayerNotFoundException` → 404
  - `TeamNotFoundException` → 404
  - `DuplicatePlayerException` → 409
  - `InvalidCredentialsException` → 401
  - `WeakPasswordException` → 400
  - Spring `AccessDeniedException` → 403
  - Any other `Exception` → 500 with the raw exception message
- Error body is always `{"message":"..."}`.

### 3.9 External integrations and operational endpoints

- MySQL via JDBC/Hibernate.
- Spring Boot Actuator:
  - Base path `/actuator`; all endpoints exposed (`management.endpoints.web.exposure.include=*`).
  - Health/info public; other actuator endpoints fall under `anyRequest().authenticated()`.
  - Health details/components/probes enabled; metrics, Prometheus and shutdown endpoints enabled in properties.
  - No frontend code references actuator.
- No email, SMS, payment, file storage, third-party sports API, cache, message broker or cloud integration exists.

### 3.10 Frontend features dependent on backend functionality

Every data-bearing frontend feature depends on the backend:
- Player/admin authentication, JWT issuance and authorization.
- Player and team CRUD, bulk create, delete-all.
- Player-to-team assignment and team lookup for signup/profile/admin forms.
- Team deletion unassignment behavior.
- Password policy enforcement (server is source of truth).
- Duplicate-email and not-found error semantics.
- All dashboard counts, directories, find pages and squad views.
- Session validation/401 behavior.
- Audit fields (`createdBy`/`updatedBy`/timestamps) populated server-side.
- Admin account provisioning.

Only static pages/assets (landing visuals, layout, forms) are backend-independent.

### 3.11 Backend tests

- `IplPlayerApplicationTests`: Spring context load smoke test.
- `AuthSecurityTests`: integration tests for weak-password rejection, anonymous player-read rejection, public team reads, forced PLAYER role on signup, player-token denial on admin writes, player reads, login success/failure, admin writes, admin bad password.
- Tests are `@SpringBootTest` and use the configured MySQL datasource; there is no test profile or H2 override. `AuthSecurityTests` is `@Transactional` (rollback), but running tests still requires a live MySQL `ipldb`.
- There are no frontend tests.

---

## 4. Database schema and relationships

### 4.1 Database type and configuration

| Setting | Value |
|---|---|
| Type | MySQL (`mysql-connector-j`) |
| URL | `jdbc:mysql://localhost:3306/ipldb` |
| Username | `root` |
| Password | `root` (plaintext local default in repository) |
| Dialect | `org.hibernate.dialect.MySQLDialect` |
| Schema management | `spring.jpa.hibernate.ddl-auto=update` |
| SQL logging | `spring.jpa.show-sql=true` |
| Database creation | Not automated; the `ipldb` schema must already exist |
| Migration tool | None (no Flyway/Liquibase) |
| SQL scripts | None in repository |

The database is entirely Hibernate-managed. There are no versioned migrations, DDL dumps, seed scripts, views, triggers or stored procedures.

### 4.2 Tables and columns

Column names below show the Java property and the likely physical name under Spring Boot's default camel-case-to-underscore naming strategy. Because the schema is generated at runtime and no live DB/DDL dump is available, exact physical names, data types, index names and FK names are **inferred, not runtime-verified**.

#### `TEAM` — `com.nt.entity.Team`

| Java property | Likely column | Java/SQL type | Constraints / notes |
|---|---|---|---|
| `teamId` | `team_id` | Integer / `int` | Primary key; sequence generator `team_gen`, sequence `seq1`, allocation size 1 |
| `teamName` | `team_name` | String / `varchar(30)` | Lombok `@NonNull` only; no JPA `nullable=false` |
| `teamOwner` | `team_owner` | String / `varchar(30)` | Lombok `@NonNull` only |
| `teamCaptain` | `team_captain` | String / `varchar(30)` | Lombok `@NonNull` only |
| `players` | — | One-to-many | Mapped by `Player.team`; LAZY; inverse side; not a column |
| `modifiedCount` | `modified_count` | Integer / `int` | `@Version` optimistic lock |
| `createdOn` | `created_on` | LocalDateTime / `datetime(6)` | `@CreationTimestamp` |
| `updatedOn` | `updated_on` | LocalDateTime / `datetime(6)` | `@UpdateTimestamp` |
| `createdBy` | `created_by` | String / `varchar(30)` | `updatable=false`; no DB not-null |
| `updatedBy` | `updated_by` | String / `varchar(30)` | No DB not-null |

#### `PLAYER` — `com.nt.entity.Player`

| Java property | Likely column | Java/SQL type | Constraints / notes |
|---|---|---|---|
| `playerId` | `player_id` | Integer / `int` | Primary key; sequence generator `player_gen`, sequence `SEQ2`, initial value 1111, allocation size 1 |
| `playerName` | `player_name` | String / `varchar(30)` | Lombok `@NonNull` only |
| `playerRole` | `player_role` | String / `varchar(30)` | Lombok `@NonNull` only |
| `jerseyNo` | `jersey_no` | Integer / `int` | Lombok `@NonNull` only |
| `age` | `age` | Integer / `int` | Lombok `@NonNull` only |
| `email` | `email` | String / `varchar(80)` | Unique; nullable |
| `passwordHash` | `password_hash` | String / `varchar(120)` | Nullable (allows non-login player records) |
| `team` | `team_id` (explicit join name `teamId`, likely normalized) | Many-to-one FK | EAGER; references `TEAM.team_id`; nullable |
| `modifiedCount` | `modified_count` | Integer / `int` | `@Version` |
| `createdOn` | `created_on` | LocalDateTime / `datetime(6)` | `@CreationTimestamp` |
| `updatedOn` | `updated_on` | LocalDateTime / `datetime(6)` | `@UpdateTimestamp` |
| `createdBy` | `created_by` | String / `varchar(30)` | Lombok `@NonNull`; no DB not-null |
| `updatedBy` | `updated_by` | String / `varchar(30)` | Lombok `@NonNull`; no DB not-null |

Notes:
- `@NonNull` is a Lombok runtime guard, not a JPA `nullable=false` declaration. The generated DDL is therefore expected to allow nulls for these columns even though the application treats them as required.
- The join column is explicitly named `teamId` in `@JoinColumn`, but the physical naming strategy may emit `team_id`. This must be confirmed against the live schema before any data import.

#### `ADMIN` — `com.nt.entity.Admin`

| Java property | Likely column | Java/SQL type | Constraints / notes |
|---|---|---|---|
| `adminId` | `admin_id` | Long / `bigint` | Primary key; `GenerationType.IDENTITY` (auto-increment) |
| `name` | `name` | String / `varchar(60)` | Nullable |
| `email` | `email` | String / `varchar(80)` | Unique, **not null** |
| `passwordHash` | `password_hash` | String / `varchar(120)` | **Not null** |
| `createdOn` | `created_on` | LocalDateTime / `datetime(6)` | `@CreationTimestamp` |
| `updatedOn` | `updated_on` | LocalDateTime / `datetime(6)` | `@UpdateTimestamp` |

### 4.3 Keys, relationships and constraints

- **Primary keys:** `TEAM.team_id`, `PLAYER.player_id`, `ADMIN.admin_id`.
- **Relationship:** `PLAYER.team_id` (many-to-one) → `TEAM.team_id` (one-to-many). A player may be unassigned; a team may have zero or many players.
- **Unique constraints:** `PLAYER.email`, `ADMIN.email`.
- **Not-null constraints:** `ADMIN.email`, `ADMIN.password_hash`, primary keys (as generated by Hibernate/JPA). Other “required” fields are application-level only.
- **Optimistic locking:** `PLAYER.modified_count`, `TEAM.modified_count`.
- **Delete behavior:** no JPA cascade on the team→player relationship. Team deletion is handled manually in the service: unassign players, flush, then delete the team. Deleting a player does not affect teams.
- **Database-level FK:** expected from the `@JoinColumn`; name/behavior not verifiable without the live schema.
- **Indexes:** primary keys and unique constraints only; no explicit secondary indexes were declared.

### 4.4 ID generation and sequences

- `TEAM.teamId`: Hibernate sequence `seq1`, allocation size 1, default initial value (starts at 1).
- `PLAYER.playerId`: Hibernate sequence `SEQ2`, initial value 1111, allocation size 1. The first generated player ID is expected to be around 1111.
- `ADMIN.adminId`: MySQL `AUTO_INCREMENT` identity.
- MySQL has no native sequence object; Hibernate may emulate `seq1`/`SEQ2` with a sequence table depending on the exact Hibernate/MySQL dialect implementation. The actual sequence tables are **not verifiable** from source.

### 4.5 SQL scripts, migrations and seed records

- **No** `schema.sql`, `data.sql`, `*.sql`, Flyway migration or Liquibase changelog exists.
- Schema is created/updated only by Hibernate `ddl-auto=update`.
- The only application-level seed is the startup `AdminSeeder` (Section 8).
- No player or team seed data exists in the repository.

### 4.6 Data integrity caveats

- Duplicate emails are pre-checked only on signup. Admin player-create and player-update rely on the DB unique constraint, which is likely to surface as a 500 with a database error message.
- Bulk create operations are not transactional and can leave partial data if a later row fails.
- The UI cannot clear a player's team through the profile/update forms (omitted `team` means “leave unchanged”).
- Updating `email` to an already-used value can fail at the DB layer.
- The generic exception handler exposes raw exception messages, which may include SQL/driver details.
- No soft-delete, archive, audit-log table or data-retention policy exists.

---

## 5. Complete API endpoint inventory

All application endpoints are JSON over HTTP. Base URL in dev is the Vite origin (proxied to `http://localhost:9999`). “Used by frontend” means directly referenced by `src/api.js` consumers.

| # | Domain | Method | Endpoint | Access | Success status | Request body | Success response | Used by frontend | Feature IDs |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Admin | POST | `/admin-api/auth/login` | Public | 200 | `{email,password}` | `AdminVo` + `role=ADMIN` + `token` | Yes | F05 |
| 2 | Player | POST | `/player-api/auth/register` | Public | 201 | `PlayerVo` with `playerName`, `email`, `password`, `playerRole`, `jerseyNo`, `age`, optional `team:{teamId}`; `role` ignored | `PlayerVo` + `role=PLAYER` + `token` | Yes | F03 |
| 3 | Player | POST | `/player-api/auth/login` | Public | 200 | `{email,password}` | `PlayerVo` + `role=PLAYER` + `token` | Yes | F04 |
| 4 | Player | POST | `/player-api/register` | ADMIN | 201 | `PlayerVo` fields; optional email/password/team | Created `PlayerVo` (no token) | Yes | F16 |
| 5 | Player | POST | `/player-api/registerAll` | ADMIN | 201 | `PlayerVo[]` | `PlayerVo[]` | Yes | F17 |
| 6 | Player | GET | `/player-api/find/{id}` | PLAYER, ADMIN | 200 | — | `PlayerVo` | Yes | F15, F18, F19 |
| 7 | Player | GET | `/player-api/findAll` | PLAYER, ADMIN | 200 | — | `PlayerVo[]` | Yes | F11, F12, F13, F14, F22 |
| 8 | Player | PUT | `/player-api/update` | PLAYER (self only), ADMIN | 200 | `PlayerVo` with `playerId` + fields; optional password/team | Updated `PlayerVo` | Yes | F13, F18 |
| 9 | Player | DELETE | `/player-api/delete/{id}` | ADMIN | 200 | — | Plain string `"Player deleted having id: <id>"` | Yes | F19 |
| 10 | Player | DELETE | `/player-api/deleteAll` | ADMIN | 200 | — | Plain string `"All Players are deleted"` | Yes | F20 |
| 11 | Team | POST | `/team-api/register` | ADMIN | 201 | `{teamName,teamOwner,teamCaptain}` | `TeamVo` | Yes | F23 |
| 12 | Team | POST | `/team-api/registerAll` | ADMIN | 201 | `TeamVo[]` | `TeamVo[]` | Yes | F24 |
| 13 | Team | GET | `/team-api/find/{id}` | Public | 200 | — | `TeamVo` | Yes | F22, F25, F26 |
| 14 | Team | GET | `/team-api/findAll` | Public | 200 | — | `TeamVo[]` | Yes | F01–F03 indirectly, F11–F14, F21–F26, F28 |
| 15 | Team | PUT | `/team-api/updateTeam` | ADMIN | 200 | `{teamId,teamName,teamOwner,teamCaptain}` | Updated `TeamVo` | Yes | F25 |
| 16 | Team | DELETE | `/team-api/delete/{id}` | ADMIN | 202 | — | Plain string `"Team deleted successfully with id : <id>"` | Yes | F26 |
| 17 | Team | DELETE | `/team-api/deleteAll` | ADMIN | 202 | — | Plain string `"All teams deleted successfully."` | Yes | F27 |
| 18 | Actuator | GET | `/actuator/health`, `/actuator/health/**` | Public | 200 | — | Health JSON | No | F32 |
| 19 | Actuator | GET | `/actuator/info` | Public | 200 | — | Info JSON | No | F32 |
| 20 | Actuator | * | `/actuator/**` (other exposed endpoints) | Authenticated | Varies | — | Actuator JSON | No | F32 |

### 5.1 Shared response contracts

**PlayerVo JSON**
```json
{
  "playerId": 1111,
  "playerName": "Example Player",
  "playerRole": "Batsman",
  "jerseyNo": 7,
  "age": 25,
  "email": "player@example.com",
  "team": {
    "teamId": 1,
    "teamName": "Example Franchise",
    "teamOwner": "Owner",
    "teamCaptain": "Captain",
    "players": null
  },
  "role": "PLAYER",
  "token": "<jwt>"
}
```
- `token`/`role` appear only on signup/login responses.
- `password` is write-only and never returned.
- `team` is `null` or omitted when unassigned.

**TeamVo JSON**
```json
{
  "teamId": 1,
  "teamName": "Example Franchise",
  "teamOwner": "Owner",
  "teamCaptain": "Captain",
  "players": null
}
```

**AdminVo JSON**
```json
{
  "adminId": 1,
  "name": "Administrator",
  "email": "admin@example.com",
  "role": "ADMIN",
  "token": "<jwt>"
}
```

**Error JSON**
```json
{ "message": "Human-readable message" }
```

### 5.2 Status-code behavior expected by the UI

| Status | Meaning in this app |
|---|---|
| 200 | Successful read/update/delete (players, team update, admin login, player login) |
| 201 | Successful player/team create and bulk create |
| 202 | Successful team delete / delete-all |
| 400 | Weak password / invalid input |
| 401 | Invalid credentials; missing/invalid/expired token; triggers frontend logout for authenticated calls |
| 403 | Wrong role or player attempting to update another player |
| 404 | Player or team not found |
| 409 | Duplicate signup email |
| 500 | Generic/unhandled errors, including DB constraint violations |

---

## 6. Authentication flow

### 6.1 Player signup

1. User opens `/signup` and submits the form.
2. Client trims email, converts jersey/age to numbers, optionally sends `team: {teamId}`, and validates password policy locally.
3. `POST /player-api/auth/register` is public.
4. Backend:
   - Requires email.
   - Validates password policy (8–72, upper/lower/digit/special).
   - Checks `existsByEmailIgnoreCase`.
   - Builds player, forces PLAYER role implicitly (role is read-only in the VO).
   - BCrypt-hashes password.
   - Sets `createdBy`/`updatedBy` to the email.
   - Saves and issues a 24h HS256 JWT with `uid=playerId`, `sub=email`, `role=ROLE_PLAYER`.
5. Frontend `login(payload)` stores `{token, role:'PLAYER', user:payload}` in state and `ipl-session`, then navigates to `/dashboard`.

### 6.2 Player login

1. `POST /player-api/auth/login` with trimmed email and password.
2. Backend looks up by email case-insensitively; missing user or wrong password produces the same `"Invalid email or password"` 401.
3. On success, returns `PlayerVo` with a fresh JWT.
4. Frontend stores the session and navigates to `/dashboard`.

### 6.3 Admin login

1. `POST /admin-api/auth/login` with email/password.
2. Backend looks up the `ADMIN` table; invalid credentials → 401.
3. On success, returns `AdminVo` with a 24h JWT (`uid=null`, `role=ROLE_ADMIN`).
4. Frontend stores the session and navigates to `/admin`.
5. There is **no public admin signup**. The only provisioning path is `AdminSeeder` at backend startup.

### 6.4 Session persistence and restoration

- localStorage key: `ipl-session`.
- Stored shape: `{ "token": "...", "role": "PLAYER"|"ADMIN", "user": { ...full auth response... } }`.
- On app load, `AuthContext` reads and parses the key; requires both `token` and `user`; normalizes role.
- `api.js` attaches the token from memory, falling back to the persisted token so a hard refresh on a protected route still sends auth before AuthProvider effects run.
- `updateUser(patch)` refreshes the cached principal after profile update while preserving the existing token.
- There is no explicit client-side expiry check; an expired JWT is detected only when the backend returns 401.

### 6.5 Logout and unauthorized handling

- Logout clears React state and removes `ipl-session`.
- Any authenticated API response with 401 calls the registered unauthorized handler, which clears state and localStorage. Domain data is unaffected.
- Network failures do not log the user out.

### 6.6 Authorization behavior

| Actor | Capabilities |
|---|---|
| Anonymous | Landing, login, signup, admin login; public team directory (used by signup dropdown); actuator health/info |
| PLAYER | Player dashboard, own profile update, read all players/teams and squads; no admin writes |
| ADMIN | Admin console; all player/team reads; create/bulk-create/update/delete/delete-all players and teams; no player dashboard/profile route (redirected to `/admin`) |
| Backend | Enforces endpoint roles and player self-update ownership; frontend guards are UX only |

### 6.7 Authentication/security observations

- The JWT is client-forgeable in a frontend-only migration unless a local verification scheme is designed. A browser-only app cannot reproduce server-side secret protection; this is an inherent security downgrade to document and accept.
- The default seeded admin password `darshan` is 7 characters and fails the stated password policy; the seeder bypasses policy, and login does not validate policy. It must not be treated as a secure production credential.
- Tokens last 24h; there is no refresh token, revocation list or server-side session store.
- The frontend trusts the stored `role` and `user` payload; there is no re-fetch of the principal on load.
- `ProtectedRoute` sets `state.from`, but login pages never consume it.

---

## 7. Feature inventory

IDs are used again in the migration mapping (Section 10).

| ID | Feature | Roles | Primary route(s) | Backend dependency | Status |
|---|---|---|---|---|---|
| F01 | Landing page with hero, CTA and session-aware buttons | Public/any | `/` | None (auth state only) | Existing |
| F02 | Public top navigation with login/signup or user shortcuts/logout | Public/any | All public routes | Session only | Existing |
| F03 | Player self-signup with profile, role select, password policy and optional franchise | Public | `/signup` | `POST /player-api/auth/register`, team list | Existing |
| F04 | Player email/password login | Public | `/login` | `POST /player-api/auth/login` | Existing |
| F05 | Admin email/password login (no public signup) | Public (admin accounts) | `/admin/login` | `POST /admin-api/auth/login` | Existing |
| F06 | Session persistence across refresh | Player/Admin | All protected routes | localStorage + JWT | Existing |
| F07 | Explicit logout | Player/Admin | Layouts | None | Existing |
| F08 | Automatic logout on 401 | Player/Admin | All authenticated calls | Backend 401 | Existing |
| F09 | Route protection and role guards | Player/Admin | All protected routes | Session role | Existing |
| F10 | Role-aware sidebar/navigation | Player/Admin | All protected routes | Session role | Existing |
| F11 | Player dashboard: squad/franchise/unassigned counts, franchise cards, squad preview, quick links | Player | `/dashboard` | `GET /player-api/findAll`, `GET /team-api/findAll` | Existing |
| F12 | Admin console: counts, all write-operation links, read-only links | Admin | `/admin` | Same two list endpoints | Existing |
| F13 | Self-service profile edit (name, email, role, jersey, age, franchise, optional password) | Player | `/profile` | `PUT /player-api/update`, team list | Existing |
| F14 | Player directory with client-side search/filter and admin view/edit/delete links | Player/Admin | `/players` | `GET /player-api/findAll` | Existing |
| F15 | Find player by numeric ID (deep-linkable via `?id=`) | Player/Admin | `/players/find` | `GET /player-api/find/{id}` | Existing |
| F16 | Admin register one player (optional login credentials and franchise) | Admin | `/players/register` | `POST /player-api/register`, team list | Existing |
| F17 | Admin bulk register players (dynamic rows, no credentials) | Admin | `/players/register-all` | `POST /player-api/registerAll`, team list | Existing |
| F18 | Admin load/update player by ID (optional password/email/team) | Admin | `/players/update` | `GET find`, `PUT update`, team list | Existing |
| F19 | Admin preview/delete one player with confirmation | Admin | `/players/delete` | `GET find`, `DELETE delete/{id}` | Existing |
| F20 | Admin delete all players with confirmation | Admin | `/players/delete-all` | `DELETE deleteAll` | Existing |
| F21 | Team directory with admin view/edit/delete links | Player/Admin | `/teams` | `GET /team-api/findAll` | Existing |
| F22 | Find team by ID with squad list and admin links | Player/Admin | `/teams/find` | `GET team find`, `GET player findAll` | Existing |
| F23 | Admin register one team | Admin | `/teams/register` | `POST /team-api/register` | Existing |
| F24 | Admin bulk register teams (dynamic rows) | Admin | `/teams/register-all` | `POST /team-api/registerAll` | Existing |
| F25 | Admin load/update team by ID | Admin | `/teams/update` | `GET find`, `PUT updateTeam` | Existing |
| F26 | Admin preview/delete one team; players are unassigned first | Admin | `/teams/delete` | `GET find`, `DELETE delete/{id}` | Existing |
| F27 | Admin delete all teams; all players are unassigned first | Admin | `/teams/delete-all` | `DELETE deleteAll` | Existing |
| F28 | Team dropdown data source (public read) used by signup/profile/admin player forms | Public/Player/Admin | Embedded `TeamSelect` | `GET /team-api/findAll` | Existing |
| F29 | Client password policy feedback plus server enforcement | Public/Player/Admin | Signup/profile/register/update | Backend `PasswordPolicy` | Existing |
| F30 | Initial admin provisioning (no public admin signup) | System | Backend startup | `AdminSeeder` + ADMIN table | Existing |
| F31 | Error/success message rendering | All | All forms/pages | `ApiError`/strings | Existing |
| F32 | Health/info/metrics/shutdown actuator surface | System | `/actuator/**` | Spring Actuator | Existing, no UI usage |
| F33 | Static visual assets and Google Fonts | All | All pages | None | Existing |
| F34 | Frontend build/dev scripts (`dev`, `build`, `preview`) | Developer | — | Node/npm | Existing; no `dev:all` |
| F35 | Backend test suite | Developer | — | Java/Maven/MySQL | Existing |

### 7.1 Modules that do **not** exist

No matches, tournaments, fixtures, scoring, points tables, player statistics, auctions, contracts, payments, ticketing, notifications, chat, media uploads, user administration CRUD, roles/permissions management, audit logs, reports/exports or search APIs were found. The app is a player/team directory with authentication and admin CRUD only.

---

## 8. Existing data and seed records

### 8.1 Seed/initialization behavior

- **Admin seed (`AdminSeeder`):** on every backend startup, if `app.admin.email` and `app.admin.password` are non-blank and no admin exists with that email, creates `Administrator` with a BCrypt hash.
- Current values in `application.properties`:
  - Email: `darshan@gmail.com`
  - Password: `darshan`
- The seed password is only 7 characters and bypasses the password policy. It works for login because login does not enforce policy.
- If an admin already exists, the seeder does nothing; changing the configured password later does **not** update the existing record.
- **No player seed records.**
- **No team seed records.**
- **No SQL seed or migration scripts.**

### 8.2 Test-created data

- Backend integration tests create players/admins at runtime. `AuthSecurityTests` is transactional and rolls back; `IplPlayerApplicationTests` only loads the context.
- Tests require the configured MySQL `ipldb`; there is no isolated test database.
- No test data is committed.

### 8.3 Frontend/browser data

- The only known localStorage key is `ipl-session`.
- It stores the JWT, role and user profile after login/signup.
- No domain data is stored in the browser today.
- Removing the key logs the user out but does not affect backend records.

### 8.4 Static assets

- Six JPG images in `IPL_Frontend/public/images/` are committed.
- No database-stored media, uploads or external asset storage exist.
- Google Fonts are fetched from the network at page load.

### 8.5 Actual database contents

The live MySQL database may contain players, teams and admins created through the app. **The actual rows, IDs, timestamps and credentials are not verifiable from the repository** and were not queried during this read-only source audit.

If existing production/demo data must survive the migration, a database export (or API-driven export) is a required Phase 4 input. Without it, the frontend-only app can only seed fresh/demo data or start empty.

### 8.6 Data that must not be destructively overwritten

- Existing browser `ipl-session`.
- Any existing backend database rows (until an approved export/import step).
- Any future `cms.*` LocalStorage data created during migration.
- The existing six image assets and all UI copy/structure.

---

## 9. LocalStorage architecture proposal

> Design only. No implementation was performed in Phase 1.

The proposal keeps the existing UI, routes, component tree, form fields, navigation, messages and workflows unchanged. The migration boundary should be the existing `src/api.js` facade: pages keep calling `playerApi`, `teamApi`, `adminApi` and receiving the same shapes/errors.

### 9.1 Storage keys and schema versioning

Recommended versioned namespace:

| Key | Purpose | Notes |
|---|---|---|
| `cms.v1.state` | Single domain document containing schema metadata, counters, admins, players and teams | One key makes multi-collection mutations atomic under a single `setItem`; simpler integrity model. |
| `cms.v1.session` | Active session `{token, role, user, issuedAt, expiresAt}` | Kept separate so logout does not rewrite domain data. |
| `cms.v1.lastGoodState` | Optional one-step backup of the last successfully written state before destructive mutations | Internal recovery aid; cap size/retention. |
| `cms.v1.corrupt.<timestamp>` | Preserved raw value when JSON parsing/validation fails | Never silently discard user data. |
| `ipl-session` | Legacy current session | Read/migrate once; keep until migration succeeds. Do not delete unknown keys. |

`schemaVersion` should live inside `cms.v1.state.meta`. A migration runner reads the version, applies ordered migrations, writes a backup first, then writes the new version. Unknown future versions must fail safe (read-only message, no overwrite).

**State document shape**
```json
{
  "schemaVersion": 1,
  "app": "cricket-management-system",
  "createdAt": "2026-12-06T00:00:00.000Z",
  "updatedAt": "2026-12-06T00:00:00.000Z",
  "seed": {
    "seeded": true,
    "seedVersion": 1,
    "seededAt": "2026-12-06T00:00:00.000Z"
  },
  "counters": {
    "nextPlayerId": 1111,
    "nextTeamId": 1,
    "nextAdminId": 1
  },
  "admins": [],
  "players": [],
  "teams": []
}
```

### 9.2 Record schemas

**Team**
```json
{
  "teamId": 1,
  "teamName": "Mumbai Indians",
  "teamOwner": "Owner Name",
  "teamCaptain": "Captain Name",
  "createdOn": "2026-12-06T00:00:00.000Z",
  "updatedOn": "2026-12-06T00:00:00.000Z",
  "createdBy": "admin@example.com",
  "updatedBy": "admin@example.com",
  "version": 0
}
```

**Player**
```json
{
  "playerId": 1111,
  "playerName": "Player Name",
  "playerRole": "Batsman",
  "jerseyNo": 7,
  "age": 25,
  "email": "player@example.com",
  "passwordHash": "<base64 PBKDF2 hash>",
  "passwordSalt": "<base64 salt>",
  "passwordIterations": 210000,
  "teamId": 1,
  "createdOn": "2026-12-06T00:00:00.000Z",
  "updatedOn": "2026-12-06T00:00:00.000Z",
  "createdBy": "player@example.com",
  "updatedBy": "player@example.com",
  "version": 0
}
```
- Store the canonical relation as `teamId` (number or `null`).
- Do **not** persist a nested team snapshot; compose the `team` object on read from the current team record to avoid stale data and preserve the API response shape.

**Admin**
```json
{
  "adminId": 1,
  "name": "Administrator",
  "email": "darshan@gmail.com",
  "passwordHash": "<base64 PBKDF2 hash>",
  "passwordSalt": "<base64 salt>",
  "passwordIterations": 210000,
  "createdOn": "2026-12-06T00:00:00.000Z",
  "updatedOn": "2026-12-06T00:00:00.000Z"
}
```

**Session**
```json
{
  "token": "<random opaque token>",
  "role": "PLAYER",
  "issuedAt": "2026-12-06T00:00:00.000Z",
  "expiresAt": "2026-12-07T00:00:00.000Z",
  "user": {
    "playerId": 1111,
    "playerName": "Player Name",
    "playerRole": "Batsman",
    "jerseyNo": 7,
    "age": 25,
    "email": "player@example.com",
    "team": { "teamId": 1, "teamName": "Mumbai Indians", "teamOwner": "...", "teamCaptain": "..." },
    "role": "PLAYER",
    "token": "<random opaque token>"
  }
}
```
Keep the outer `{token, role, user}` shape because `AuthContext` already consumes it. `issuedAt`/`expiresAt` are additive fields for local validation. The inner `user` should mirror the current auth response payload (including `token` and `role`) to avoid touching components.

### 9.3 Repository and service structure

Recommended new files (names illustrative; implementation belongs to Phase 2+):

```text
src/
├─ storage/
│  ├─ keys.js                 Storage key constants and namespace helpers
│  ├─ localStore.js           Safe JSON read/write/remove, quota handling, backup/restore
│  ├─ schema.js               Current schemaVersion, validators, migration runner
│  └─ seed.js                 Non-destructive bootstrap/seed and legacy session import
├─ repositories/
│  ├─ playerRepository.js     CRUD/query over state.players
│  ├─ teamRepository.js       CRUD/query over state.teams
│  └─ adminRepository.js     Admin lookup/create
├─ services/
│  ├─ authService.js          signup/login/logout/session validation
│  ├─ sessionService.js       Read/write `cms.v1.session`, legacy `ipl-session` migration
│  ├─ playerService.js        Business rules, team composition, self-update rule
│  ├─ teamService.js          Business rules, unassign-on-delete
│  └─ passwordService.js      PBKDF2 hash/verify via Web Crypto
├─ data/
│  └─ demoSeed.js             Optional, explicit, non-destructive demo dataset
└─ api.js                     Existing facade; internals delegate to local services
```

Recommended layering:
1. **Storage client** — only place that touches `window.localStorage`; catches exceptions; validates JSON; never throws raw `QuotaExceededError` to pages.
2. **Repositories** — load/save the single state document, query by ID/email/team, assign IDs, increment versions; no UI rules.
3. **Services** — authorization checks, password policy, uniqueness, relationship rules, audit fields, API-shaped mapping (including nested `team`), exact error messages.
4. **API facade** — keep exported names/signatures (`api`, `ApiError`, `playerApi`, `adminApi`, `teamApi`, `setAuthToken`, `setUnauthorizedHandler`, `SESSION_STORAGE_KEY`) so no page/component changes are required.

### 9.4 ID generation

- Use explicit counters in `cms.v1.state.counters`; never infer from array length.
- Initialize from existing records’ maximum IDs on first load: `nextPlayerId = max(1111, max(playerId)+1)`, `nextTeamId = max(1, max(teamId)+1)`, `nextAdminId = max(1, max(adminId)+1)`.
- Preserve the backend’s observable starting point for players (1111) and numeric IDs everywhere; the UI and query-string deep links expect numbers.
- Increment and persist the counter in the same state write as the new record.
- On import from a DB export, continue after the highest imported ID.

### 9.5 Validation and business rules to preserve

- Password policy exactly as today: required, 8–72, uppercase, lowercase, digit, special; same user-facing messages where surfaced.
- Signup requires email and password; signup always produces a PLAYER; client-supplied role is ignored.
- Player email uniqueness case-insensitive across players (trim, compare lower-case); admin emails are a separate namespace, matching separate backend tables/routes.
- Login failure message stays generic: `"Invalid email or password"`.
- Player self-update only: a PLAYER session may update only `session.user.playerId`; ADMIN may update any; violation → 403 with the existing message.
- Admin-only writes return 403 for PLAYER/none with the existing security message.
- Team assignment must reference an existing team; invalid team → 404-style `"Invalid team id"`.
- Update semantics: only provided/non-null fields change; omitted `team` leaves the existing team unchanged (preserves the current “Unassigned” behavior); omitted email leaves it unchanged; provided password is policy-checked and re-hashed.
- Delete player: 404-style `"Player not exist or wrong id"` if missing; success message `"Player deleted having id: <id>"`.
- Delete all players: clear players only; success `"All Players are deleted"`.
- Delete team: unassign all players with that `teamId`, then delete; success `"Team deleted successfully with id : <id>"`; missing → `"Team not found with id : <id>"`.
- Delete all teams: unassign every player, then clear teams; success `"All teams deleted successfully."`.
- Bulk create: preserve returned array and UI success text (`N players registered` / `N teams registered`). Prefer validating all rows before writing to avoid partial data; document this as an intentional integrity improvement, or replicate backend partial semantics if strict parity is required. Recommendation: atomic all-or-nothing.
- Response shapes: compose nested `team` on player reads; include `role`/`token` on auth responses; keep `players: null` on team responses (or omit consistently) so pages that read `team.teamName` etc. continue to work.
- Audit fields: use the acting session identity (admin email/name or player email) instead of OS `user.name`; these fields are not displayed by the UI, so exact string parity is low-risk. Timestamps should be ISO strings.
- Ordering: return players/teams in ascending ID order for deterministic directories and dashboards. The old JPA order was not explicitly guaranteed; this is a safe stabilization.
- Session expiry: mirror 24h lifetime; validate on load and before authenticated operations; invalid/expired → clear session only and behave like a 401.
- Delete-all does not automatically invalidate already-created sessions (matching backend JWT behavior); the next operation that needs the missing record returns 404.

### 9.6 Authentication and session persistence design

- **Hashing:** Web Crypto `crypto.subtle.deriveBits` with PBKDF2-HMAC-SHA-256, a random 16-byte salt per credential, and a stored iteration count (e.g. 210,000). Base64-encode salt/hash. Verify by re-deriving and comparing.
- **Token:** random opaque value (`crypto.randomUUID()` plus random bytes). It is a local session identifier, **not** a signed JWT. Do not pretend it provides backend-equivalent security.
- **Session key:** `cms.v1.session` with `{token, role, user, issuedAt, expiresAt}`.
- **Legacy migration:** on first load, if `ipl-session` exists:
  1. Parse and validate shape.
  2. Try to match `user.playerId`/`user.email` (PLAYER) or `user.adminId`/`user.email` (ADMIN) in local state.
  3. If matched, create `cms.v1.session` from the local record and preserve `ipl-session` until the migration is confirmed.
  4. If unmatched, do not destroy data; either keep the legacy session (trusting the payload for the remainder of its life) or require a fresh login, documented as a one-time UX decision. Recommendation: require re-login only when the referenced account truly does not exist; never wipe domain state.
- **Logout:** remove `cms.v1.session`; do not touch domain data.
- **Unauthorized behavior:** the local facade calls the registered `onUnauthorized` handler and throws `ApiError(..., 401)`, preserving the current AuthContext flow.
- **Authorization:** every mutating local service re-checks the session role/ownership; frontend route guards remain as UX.

### 9.7 Non-destructive dummy-data seeding

- Seed only when `cms.v1.state` is absent/new and all domain collections are empty; never merge over existing players/teams/admins.
- Write `seed.seeded=true`, `seedVersion`, `seededAt` before/with the seed write; never reseed over user data.
- **Admin:** seed the current development admin (`darshan@gmail.com` / `darshan`) only to preserve existing login parity, flagged as dev-only and insecure. Alternatively use a documented stronger seed password; this is a product decision for Phase 3. Do not expose a public admin signup.
- **Players/teams:** the original app has no demo data. Recommended default is **no fabricated player/team records**; provide an optional, explicitly enabled demo dataset (team names/players) only if the user wants a populated first-run experience. If enabled, make it idempotent and clearly marked.
- Never overwrite keys with unknown/foreign names; leave user-created `cms.*` data intact.
- Provide a documented reset/seed path for developers that is explicit, confirmed and backed up — not an automatic destructive action.

### 9.8 Data integrity and error handling

- **Atomic domain writes:** mutate a deep-cloned state object, validate, then write `cms.v1.state` once. On failure, leave the old key untouched.
- **Backup before destructive operations:** copy current state to `cms.v1.lastGoodState` before delete/delete-all/team-delete; restore it if the final write fails.
- **Quota:** catch `QuotaExceededError`/`SecurityError`; return a user-facing `ApiError` without corrupting state. Domain data is small, but images stay out of storage.
- **Corrupt JSON/schema:** preserve the raw value under `cms.v1.corrupt.<timestamp>`, then initialize a safe empty state or refuse to write; never silently wipe.
- **Schema migrations:** ordered functions keyed by `schemaVersion`; back up first; idempotent; fail closed on unknown future versions.
- **Referential integrity:** validate `teamId` on player create/update; unassign on team delete; never store nested team snapshots; ignore/report orphaned `teamId` values on read (treat as unassigned and log).
- **Multi-tab:** read the latest state before each mutation and compare `version`/`updatedAt`; optionally listen to the `storage` event and refresh read-only views. At minimum, prevent lost updates by re-reading inside a single synchronous mutation.
- **Numbers:** coerce/validate IDs, jersey numbers and ages as finite integers; reject `NaN`/empty required numeric inputs with clear messages. Preserve `Number(...)` expectations in pages.
- **Dates:** store ISO-8601 UTC strings; format only if the UI ever renders them (it currently does not).
- **No image storage:** keep `public/images` as files.

### 9.9 Security limitations to acknowledge

A frontend-only LocalStorage app cannot provide the same security properties as the Spring backend:
- Password hashes and session tokens are visible to any script running on the origin (XSS).
- Session roles/tokens can be edited by the user; authorization is convention/UX, not a trust boundary.
- There is no server-side secret, token signature verification, rate limiting, account lockout, audit trail or centralized revocation.
- PBKDF2 raises the cost of offline guessing but does not make LocalStorage secrets safe from a compromised browser.
- The migration should preserve the **workflow and UX**, not claim backend-equivalent security. Document this explicitly for stakeholders.

---

## 10. Feature migration mapping

| ID | Existing feature | Current implementation | LocalStorage implementation target | Parity notes |
|---|---|---|---|---|
| F01 | Landing page | Static React + auth state | No data change; `AuthContext` continues to read local session | Keep exact copy/layout/images; admin CTA quirk preserved |
| F02 | Public navigation | `PublicLayout` + `AuthContext` | Same component; session source becomes local storage | No visual change |
| F03 | Player signup | `POST /player-api/auth/register` → BCrypt + DB + JWT | `authService.signup`: validate policy, unique email, PBKDF2 hash, create player, issue local session | Same form/fields/errors; force PLAYER role |
| F04 | Player login | `POST /player-api/auth/login` → BCrypt verify + JWT | `authService.login`: lookup, verify PBKDF2, issue session | Generic invalid-credentials message |
| F05 | Admin login | `POST /admin-api/auth/login` → ADMIN table + BCrypt + JWT | `authService.adminLogin` against `state.admins` | Seeded admin; no public signup |
| F06 | Session persistence | `ipl-session` localStorage + JWT | `cms.v1.session`; one-time legacy import | Keep `{token, role, user}` shape; add expiry validation |
| F07 | Logout | Remove `ipl-session` | Remove `cms.v1.session` only | Domain data untouched |
| F08 | 401 auto-logout | Backend 401 → handler clears session | Local facade throws `ApiError(...,401)` for invalid/expired session; invokes handler | Same UX; no network dependency |
| F09 | Route guards | `ProtectedRoute` role checks | Keep component; session from local service | Same redirect targets |
| F10 | Role-aware navigation | Conditional links from session role | Same | Same labels/order |
| F11 | Player dashboard | Two list API calls; client aggregates | Repository queries + same client aggregation/team composition | Counts/cards/squad preview identical |
| F12 | Admin dashboard | Two list API calls; counts + links | Same local queries; links unchanged | No reports/charts added |
| F13 | Self profile edit | `PUT /player-api/update` + ownership check; `updateUser` | `playerService.update` with session ownership; refresh cached user | Preserve optional password, team semantics |
| F14 | Player directory/search | `findAll` + client filter | Repository list + same filter logic | Numeric IDs preserved; ascending ID order |
| F15 | Find player | `GET find/{id}`, `?id=` deep link | Repository get by numeric ID; same error message | Back/forward/deep link works |
| F16 | Admin register player | `POST /register` + optional credentials/team | `playerService.create`; hash if password; optional email/team | Same validation/errors; consider atomic duplicate email check |
| F17 | Admin bulk register players | `POST /registerAll` loop | `playerService.createMany`; validate all then commit | Recommend all-or-nothing; return saved array |
| F18 | Admin update player | Load + `PUT /update` | Repository update + team composition | Preserve partial-update semantics; admin any ID |
| F19 | Admin delete player | Preview + delete + string message | Repository/tombstone removal + exact message | 404 message for missing |
| F20 | Admin delete all players | `DELETE /deleteAll` + confirm | Clear `state.players` with backup; exact message | Teams/admins/session retained |
| F21 | Team directory | `GET /team-api/findAll` | Repository team list | Ascending team ID |
| F22 | Find team + squad | Team find + player findAll filter | Team get + player query by `teamId`; compose squad | Same squad rendering and links |
| F23 | Register team | `POST /team-api/register` | `teamService.create` | Same required fields/audit |
| F24 | Bulk register teams | `POST /team-api/registerAll` | `teamService.createMany`; validate all then commit | Return saved array; atomic recommended |
| F25 | Update team | Load + `PUT /updateTeam` | Repository update by `teamId` | Same not-found/error text |
| F26 | Delete team | Load + delete; unassign players first | `teamService.remove`: set affected players’ `teamId=null`, then delete | Preserve 202-style success message |
| F27 | Delete all teams | Unassign all players, clear teams | Same in one state mutation | Exact success message |
| F28 | Team dropdown | Public `GET /team-api/findAll` | Direct repository read; no auth required | Used by public signup |
| F29 | Password policy | Client util + backend validator | Keep client util; reuse it in `passwordService`/services as source of truth | Same messages and rules |
| F30 | Admin bootstrap | `AdminSeeder` at backend startup | Non-destructive seed in `storage/seed.js` | Dev-only credentials documented |
| F31 | Error/success messaging | `ApiError`/string messages; `Message` component | Local facade throws same `ApiError`; return same success strings | No page changes |
| F32 | Actuator/health | Spring Actuator | Not applicable to frontend-only app; no UI dependency | Document as intentionally retired in Phase 6 |
| F33 | Images/fonts | Local JPGs + Google Fonts | Keep files and links unchanged | Preserve visuals exactly |
| F34 | Build/dev scripts | Vite `dev/build/preview` in `IPL_Frontend` | Add root `dev:all` in Phase 5; frontend script unchanged | `npm run dev:all` → Vite :5173 |
| F35 | Backend tests | JUnit/MockMvc tests | Not applicable after backend removal; add local layer tests in Phase 2–4 | Keep backend tests until Phase 6 |

### 10.1 Contract-level mapping for `api.js`

To avoid touching pages, `api.js` should keep these exact signatures and behaviors:

```text
playerApi.signup(body)      -> Promise<PlayerVo>  (public)
playerApi.login(body)       -> Promise<PlayerVo>  (public)
playerApi.register(body)    -> Promise<PlayerVo>  (admin)
playerApi.registerAll(body) -> Promise<PlayerVo[]> (admin)
playerApi.find(id)          -> Promise<PlayerVo>
playerApi.findAll()         -> Promise<PlayerVo[]>
playerApi.update(body)      -> Promise<PlayerVo>
playerApi.remove(id)        -> Promise<string>
playerApi.removeAll()       -> Promise<string>

adminApi.login(body)        -> Promise<AdminVo>   (public)

teamApi.register(body)      -> Promise<TeamVo>    (admin)
teamApi.registerAll(body)   -> Promise<TeamVo[]>  (admin)
teamApi.find(id)            -> Promise<TeamVo>
teamApi.findAll()           -> Promise<TeamVo[]>  (public)
teamApi.update(body)        -> Promise<TeamVo>    (admin)
teamApi.remove(id)          -> Promise<string>
teamApi.removeAll()         -> Promise<string>
```

The facade must also retain `ApiError`, `api()`, `setAuthToken()`, `setUnauthorizedHandler()` and `SESSION_STORAGE_KEY` for `AuthContext` compatibility.

---

## 11. Risks and migration dependencies

### 11.1 Risks

| # | Risk | Impact | Mitigation |
|---|---|---|---|
| R1 | **Security downgrade** — browser-only hashing/session cannot match BCrypt + server-signed JWT | Stored credentials and roles are user-accessible; no trust boundary | Document explicitly; use PBKDF2 + random session tokens; never claim equivalence; keep dev-only credentials clearly marked |
| R2 | **Session contract coupling** — `AuthContext`/`api.js` expect `token`, `role`, `user`, 401 handler, `ipl-session` | Auth breaks or forces logout if shape changes | Preserve `{token, role, user}`; add fields only; one-time legacy migration; keep `SESSION_STORAGE_KEY` export |
| R3 | **Response-shape coupling** — pages read `p.team?.teamName`, `p.teamId`, `t.teamId`, numeric IDs, `players: null` on teams | Lists/dashboards/squads silently break | Compose nested `team` on reads; preserve numeric IDs; contract tests for every page’s fields |
| R4 | **Multi-key / multi-tab consistency** — players and teams live in separate concepts | Orphaned team references or lost updates | Single `cms.v1.state` write; re-read before mutation; version/updatedAt guard; optional storage-event refresh |
| R5 | **Team deletion integrity** — backend unassigns players before delete | Orphaned `teamId` values | Implement unassign-then-delete in one state transaction; test both single and delete-all |
| R6 | **ID collisions / sequencing** — player IDs start at 1111; UI uses numeric IDs and deep links | Duplicate records/links break | Persistent counters initialized from max IDs; create record + counter in one write |
| R7 | **Case-insensitive email uniqueness** — only signup pre-checks today; DB constraint backs admin paths | 500s or duplicate local accounts | Enforce trim/lower-case uniqueness in all create/update paths; return 409-style error |
| R8 | **Bulk partial writes** — backend loops without transaction | Partial data after an error, invisible until reload | Validate all rows first and commit once (recommended); document behavior change |
| R9 | **“Unassigned” update quirk** — selecting Unassigned does not clear a team | Preserving it keeps a known bug; fixing it changes behavior | Preserve current semantics in parity phase; only change with explicit approval and UI review |
| R10 | **Weak seeded admin** — `darshan@gmail.com` / `darshan` is 7 chars, bypasses policy | Insecure default | Preserve for dev parity only or use a stronger documented seed; force change guidance |
| R11 | **Existing DB data** — no SQL dump/export in repo; actual rows unknown | Data loss if backend/DB is removed without export | Obtain an export or API snapshot before Phase 6; import into `cms.v1.state` in Phase 4; never delete DB until verified |
| R12 | **Startup gap** — no root package.json; `dev:all` fails; no `node_modules` | Final command cannot run | Add root script in Phase 5; run `npm install` in `IPL_Frontend` (not in Phase 1); verify on Windows/Node 26 |
| R13 | **No frontend tests** | High regression risk while changing data layer | Add contract/unit tests for repositories/services and manual route walkthroughs per phase |
| R14 | **Backend tests require live MySQL** | Test/verification friction; hidden DB dependency | Keep backend tests untouched until Phase 6; use isolated test data in local layer |
| R15 | **localStorage quota** (~5 MB per origin) | Writes fail if data grows or backups accumulate | Keep images out; cap backup retention; handle quota errors; show `ApiError` |
| R16 | **XSS / browser compromise** | Any script can read/modify credentials and domain data | Sanitize/render only React text (current app does); document that client state is not trusted |
| R17 | **External Google Fonts dependency** | Offline/blocked network changes typography | Preserve current links (UI parity); optionally self-host later with approval, not in Phase 1 |
| R18 | **Ordering differences** — JPA `findAll` order is not guaranteed | Directory/dashboard ordering may change | Sort ascending by ID in local layer; verify visually |
| R19 | **Error-text drift** — exact messages/statuses visible in UI | Perceived behavior change | Copy exact messages/statuses (`404`, `409`, `401`, `403`, delete strings) into local services |
| R20 | **Date/type coercion** — form `Number()` conversions and numeric comparisons | Empty/invalid input becomes `NaN`; strict comparisons fail if IDs are strings | Validate finite integers in services; store IDs as numbers; keep `Number()`-friendly responses |
| R21 | **Mixed-mode during migration** — backend and local data can diverge | Confusing partial behavior in intermediate phases | Keep Phase 2 dormant; switch the whole facade in Phase 3; no long-lived split-brain mode |
| R22 | **Actuator removal** — exposure includes shutdown and many endpoints | Operational behavior disappears | Confirm no UI dependence (none found); document retirement in Phase 6 |
| R23 | **Unknown physical schema** — naming/sequence/FK details inferred | Import/export mismatches | Inspect live DB/DDL before any import; do not assume column names |
| R24 | **Pre-existing untracked report** | Git baseline noise | This report remains untracked; no staging/commit; do not delete unrelated untracked work |

### 11.2 Migration dependencies (ordered)

1. **Approval of this baseline** and the target LocalStorage design.
2. **Decision on existing data:** export/import the live MySQL data, or explicitly start from an empty/seeded local store.
3. **Decision on admin seed credentials** (preserve `darshan` for dev parity vs. stronger documented seed).
4. **Decision on bulk-write semantics** (strict backend partial parity vs. atomic all-or-nothing).
5. **Confirmation that the UI must remain byte-for-byte/visually unchanged**, including the known quirks (admin landing CTAs, `state.from` unused, Unassigned behavior, copy text).
6. **Frontend dependency install** (`IPL_Frontend/node_modules`) before any runtime verification. Not performed in Phase 1.
7. **Root orchestration** for `npm run dev:all` in Phase 5.
8. **Backend removal approval** only after parity/verification (Phase 6). No backend/DB files may be deleted before that.

---

## 12. Six-phase migration roadmap

### Phase 1 — Audit and baseline (this phase)

**Status:** Complete; awaiting approval.

- Inventory frontend, backend, database, APIs, auth, features, seed data and Git state.
- Produce this `MIGRATION_BASELINE.md`.
- Change no application code/config, install nothing, delete nothing, commit nothing.
- **Exit gate:** stakeholder approval of the baseline and migration design.

### Phase 2 — LocalStorage foundation (dormant)

- Add `storage/`, `repositories/`, `services/`, `data/` modules.
- Implement key constants, safe storage client, schema version/migrations, counters, seed/bootstrap, PBKDF2 password service, session service, domain repositories/services.
- Add contract/unit tests for the new layer.
- Keep the app's runtime behavior unchanged (existing `api.js`/backend still authoritative); no UI edits.
- **Exit gate:** build passes; layer tests pass; no visual/route changes; existing data keys untouched.

### Phase 3 — Local API facade and auth cutover

- Replace `api.js` internals with local service calls while preserving every export/signature/response shape/status/message.
- Implement local signup/login/admin login/logout/session restore/expiry and 401-style handling.
- One-time migrate `ipl-session` to `cms.v1.session` non-destructively.
- Switch all reads/writes to LocalStorage in one controlled cutover (avoid mixed backend/local data).
- Keep backend files in place as reference.
- **Exit gate:** every page/route/feature works with the frontend alone; login, signup, CRUD, bulk, delete-all, find, dashboards and guards verified; no UI diffs.

### Phase 4 — Parity, data import and hardening

- Walk every route/workflow against the baseline; fix parity gaps.
- Import existing MySQL data if provided (map IDs/relationships; preserve counters).
- Harden validation, email uniqueness, atomic bulk operations, team unassign integrity, quota/corruption handling, multi-tab behavior and error messages.
- Document seed credentials and storage reset procedure.
- **Exit gate:** parity checklist complete; imported data verified; destructive actions confirmed safe/non-destructive to unknown keys; local layer tests pass.

### Phase 5 — Startup and documentation for frontend-only run

- Add root `package.json` with `dev:all` (e.g. `npm --prefix IPL_Frontend run dev`), private/no new dependencies unless approved.
- Ensure the command starts Vite on port 5173 and prints `http://localhost:5173`.
- Remove/retire the Vite backend proxy and `VITE_API_BASE` assumptions where no longer needed; keep the UI unchanged.
- Add/refresh run documentation and seed/admin instructions.
- Verify from a clean shell with frontend dependencies installed.
- **Exit gate:** `npm run dev:all` works from the repository root with no Java/Maven/MySQL running.

### Phase 6 — Backend/database removal and final verification

- Only after explicit approval: remove `IPL_Player/`, Maven wrapper/config, backend-only references and database setup docs.
- Remove obsolete root Eclipse metadata only if confirmed.
- Run full route/workflow smoke tests and a production build (`npm run build`) plus `npm run dev:all`.
- Final audit: no Java/Maven/Spring/MySQL requirement, no broken imports/routes, UI preserved.
- **Exit gate:** frontend-only application verified; all existing features working; Git state reviewed with the user before any commit.

**Per-phase non-negotiables:** preserve the existing UI, routes, features and workflows; never delete backend/DB before Phase 6 approval; never overwrite existing user data; no dependency installs or config changes without explicit approval in that phase.

---

## 13. Git baseline

Recorded at audit time (before writing this report):

| Item | Value |
|---|---|
| Repository root | `C:\CricketManagementSystem` |
| Current branch | `master` |
| Upstream | `origin/master` (up to date at audit start) |
| HEAD commit | `84fb847cd85212a01eee090b544d9cf5e6c29b57` |
| HEAD subject | `final publish code completed` |
| HEAD date | `2026-10-09 16:04:46 +0530` |
| Remote | `https://github.com/darshan7620/CricketManagementSystem.git` (fetch/push) |
| Tracked files | 87 (`git ls-files`) |
| Staged changes | None |
| Modified tracked files | None |
| Deleted tracked files | None |
| Untracked files | `MIGRATION_BASELINE.md` only |
| Stashes | None (`git stash list` empty) |
| `core.autocrlf` | `true` |
| Line-ending config | `IPL_Player/.gitattributes`: `/mvnw text eol=lf`, `*.cmd text eol=crlf` |

**Raw status at audit start**
```text
## master...origin/master
?? MIGRATION_BASELINE.md
```

**Git actions performed during Phase 1:** read-only inspection only. No `add`, `commit`, `checkout`, `reset`, `clean`, `stash` or branch operations. This report remains untracked; nothing was staged or committed.

> The `MIGRATION_BASELINE.md` entry was already present as an untracked draft before this audit. It was replaced with this verified report, so the working-tree status remains exactly one untracked file.

---

## Appendix A — Audit method and limitations

**Method**
- Enumerated every tracked file (87) and read all frontend/backend source, configuration, tests and project metadata.
- Traced every frontend API call to its backend controller/service/repository/entity.
- Verified current startup behavior (`npm run dev:all` failure) and dependency installation state (`node_modules` absent) without installing anything.
- Recorded Git state before and after the audit.

**Not verified (source-only audit)**
- Actual live MySQL schema/DDL, indexes, FK names, sequence tables and row data.
- Runtime behavior of the app (frontend/backend not started; no DB queried).
- Real Spring Boot dependency resolution/build in this environment (`target/` absent; Maven not run).
- Exact physical column names where Hibernate naming strategy applies.
- Whether the declared Spring Boot 4.1.0 parent resolves in the target environment.
- Production/deployment configuration (none present).
- Any secrets or configuration outside the repository.

**Audit-only confirmation**
- No application source file was modified.
- No configuration was changed.
- No dependency was installed.
- No file or database record was deleted.
- No Git change was staged or committed.
- No Phase 2 work was started.

**End of Phase 1. Awaiting approval before Phase 2.**
