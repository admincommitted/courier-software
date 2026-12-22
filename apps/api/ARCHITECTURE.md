# Courier API: how the code is organised

Express 5 + TypeScript + Prisma 7 on **MS SQL Server** (database `Courier360`).

```
src/
  server.ts              starts HTTP, connects the database (retries), starts background jobs, graceful shutdown
  app.ts                 Express app: helmet, CORS, gzip, request log, JSON body, routes, 404, error handler
  routes.ts              every module router (public + protected), mounted under /api
  jobs.ts                background jobs (tracking sync, alerts...) started by server.ts
  config/                env.ts (zod-checked .env), database.ts (MS SQL settings)
  core/
    http/                HttpStatus codes, ApiError classes, sendFile / sendCsv
    logger.ts            pino logger (logger, childLogger('module'))
  lib/
    prisma.ts            the one Prisma client (+ JSON column parsing), toJson(), DbClient / DbTx types
    jsonFields.ts        which columns hold JSON text
  constants/enums.ts     allowed values of former enum columns (ShipmentStatus.BOOKED ...)
  middlewares/           authenticate / requirePermission / requirePortalUser, validate (zod), uploadFile (multer),
                         requestLogger, errorHandler + notFoundHandler
  utils/                 shared helpers: audit, csv, dates, money, pagination, sequence, validators, zod, db, jwt, scope
  types/express.d.ts     req.user, req.valid, req.rawBody
  modules/<module>/      one folder per business area (see below)
prisma/schema/*.prisma   schema split per domain (one file = one area, several models)
prisma/migrations/       SQL Server migrations
```

## A module

```
modules/users/
  users.routes.ts        Router: path + requirePermission + validate + controller function
  users.controller.ts    reads req (req.valid.body / query / params, authUser(req)), calls the service, sends the answer
  users.service.ts       all database work and business rules; class + one exported instance (usersService)
  users.validation.ts    zod schemas + their types (createUserBody / CreateUserBody)
  roles/                 inner module: same four files for a sub-area
```

Flow: `routes.ts` (root) → `users.routes.ts` → `users.controller.ts` → `users.service.ts` → `lib/prisma.ts`.

Rules:
- **Service** = class with no constructor arguments + `export const xService = new XService()` in the same file.
  Other modules import that instance (`import { shipmentsService } from '../shipments/shipments.service'`).
  Plain helper files (rate engine, PDF/label builders, carrier adapters) stay plain functions.
- **Controller** = exported async functions `(req, res)`. No database calls in controllers. Express 5 passes thrown
  errors (also from async functions) to the error middleware, so no try/catch and no asyncHandler.
- **Routes** = the module's full paths (`/users/:id`), not a prefix. Fixed paths before `/:id`.
  Default export: protected router (behind login). Routes that need no login go in a second router,
  `export const xPublicRoutes`. Both are listed in `src/routes.ts`.
- **Validation** with zod via `validate({ body, query, params })`; the controller reads `req.valid.body as XBody`.
- **Errors**: throw `BadRequestError`, `NotFoundError`, `ForbiddenError`, `ConflictError`, `ValidationError` ... from
  `core/http`. Body sent: `{ statusCode, message, ...extra }` (field errors: `{ message, errors: [{ path, message }] }`).
- **Status codes**: `HttpStatus.CREATED` for POST that creates (the old API answered 201 to every POST unless told otherwise).
- **Answers** are the data itself: `res.json(data)`. Files: `sendFile`, CSV: `sendCsv`.
- **Logging**: `childLogger('tracking')`, never `console.log`.

## MS SQL Server specifics

- Text search: plain `contains` already ignores case (no `mode: 'insensitive'`).
- Former enums are `String` columns; values and types in `constants/enums.ts`.
- JSON columns are text. **Reading**: already parsed objects (lib/prisma.ts). **Writing**: `toJson(value)`.
  JSON filters (`path`, `string_contains`, `array_contains`) do not exist: search the text with `contains`.
- Raw SQL only through `Prisma.sql` templates (parameters, never string building), SQL Server syntax:
  `[Table].[column]`, `OUTPUT inserted.x` (not RETURNING), `TOP n` / `OFFSET .. FETCH` (not LIMIT), `IN (${Prisma.join(ids)})`.
- Row locks: `lockRows(tx, 'Shipment', ids)` from `utils/db.ts`.
- A unique column that can be NULL is a filtered unique index in the migration (many NULLs allowed).

## Database changes

1. Edit the right file in `prisma/schema/`.
2. `npm run db:migrate:new > prisma/migrations/<yyyymmddhhmmss>_<name>/migration.sql` (SQL for the difference), check it.
3. `npm run db:migrate` (applies it), `npm run db:generate`.
