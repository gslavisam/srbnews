# Serbian News

**Serbian News** je PWA aplikacija za praćenje i čitanje vesti iz domaćih i regionalnih srpskih izvora. Aplikacija agregira RSS feedove, omogućava filtriranje po kategorijama i izvorima, čuva omiljene portale i podržava čitanje sačuvanih članaka bez mreže.

## Funkcionalnosti

- agregacija RSS vesti iz više srpskih i regionalnih portala
- sortiranje po najnovijim ili najpopularnijim vestima
- kategorije: vesti, kolumne, sport, biznis, tehnologija, kultura i zabava
- pretraga naslova i filtriranje po izvorima
- katalog portala sa pretragom i izborom omiljenih izvora
- uvoz i izvoz omiljenih izvora kroz OPML fajl
- lokalno čuvanje omiljenih portala i sačuvanih članaka
- čist režim čitanja članka sa podešavanjem veličine teksta
- PWA instalacija i offline keširanje
- statički build za Vite/Vercel i Express server za lokalno pokretanje

## Tehnologije

- React 19 i TypeScript
- Vite 8
- Express
- Tailwind CSS 4
- RSS Parser
- Mozilla Readability i JSDOM
- Vite PWA/Workbox

## Zahtevi

- Node.js 20 ili noviji
- npm ili Bun

## Lokalno pokretanje

1. Instalirajte zavisnosti:

```bash
npm install
```

2. Pokrenite razvojni server:

```bash
npm run dev
```

3. Otvorite `http://localhost:3000`.

Aplikacija koristi port iz promenljive `PORT`, ako je zadata. Na primer:

```bash
PORT=4000 npm run dev
```

Za razvojni server na Windows PowerShell-u:

```powershell
$env:PORT="4000"
npm run dev
```

Posebni API ključevi nisu potrebni za osnovno pokretanje. Projekat može koristiti sledeće promenljive okruženja:

| Promenljiva | Podrazumevano | Opis |
|---|---:|---|
| `PORT` | `3000` | Port Express servera |
| `NODE_ENV` | razvojni režim | Postavite na `production` za serviranje `dist` foldera |
| `DISABLE_HMR` | `false` | Onemogućava Vite HMR i praćenje fajlova |

## Build i produkcija

```bash
npm run build
```

Zatim pokrenite produkcioni Express server u PowerShell-u:

```powershell
npm run build
$env:NODE_ENV="production"
npx tsx server.ts
```

Drugi načini pokretanja:

```bash
npm run lint
npm run preview
```

- `npm run lint` proverava TypeScript tipove.
- `npm run preview` pokreće Vite preview builda.

## API

Aplikacija ima sledeće interne rute:

| Ruta | Parametri | Opis |
|---|---|---|
| `GET /api/health` | — | Provera dostupnosti servera |
| `GET /api/sources` | — | Lista svih dostupnih izvora |
| `GET /api/news` | `sources`, `category`, `sort`, `limit`, `refresh` | Agregirane vesti |
| `GET /api/article` | `url` | Čist tekst članka |

Primer zahteva za vesti:

```text
/api/news?sources=n1,danas&category=SVE&sort=latest&limit=100
```

Čitač članka prihvata samo domene iz konfigurisanog kataloga izvora i blokira lokalne i privatne mrežne adrese.

## Struktura projekta

```text
api/             Vercel serverless handleri
public/          PWA ikone i statički resursi
src/
  components/   React komponente interfejsa
  hooks/        React hookovi
  server/       RSS i čitanje članaka
  shared/       Katalog izvora i zajednički tipovi
  utils/        OPML i pomoćne funkcije
server.ts        Express server i Vite middleware
vite.config.ts   Vite i PWA konfiguracija
vercel.json      Vercel rewrites i cache zaglavlja
```

## Dodavanje ili ažuriranje izvora

Izvori se definišu u `src/shared/sources.ts` u nizu `SOURCES_CATALOG`.

Svaki izvor ima:

- jedinstveni `id`
- naziv i skraćeni naziv
- grupu
- početnu adresu sajta
- dozvoljene domene
- boju
- jedan ili više RSS feedova sa kategorijom
- opis

## Deploy na Vercel

Projekat sadrži `vercel.json` i handleri u folderu `api/`. Pri povezivanju repozitorijuma sa Vercelom obično je dovoljno podrazumevano detektovati Vite projekat i deployovati trenutno stanje grane.

## Licenca

Licenca projekta nije navedena u repozitorijumu. Pre ponovne distribucije dodajte odgovarajuću licencu i proverite uslove korišćenja svih RSS sadržaja i portala.
