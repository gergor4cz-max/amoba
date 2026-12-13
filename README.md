# Amőba platform — telepítés

Online amőba (5 egy sorban, végtelen tábla) az osztálynak: belépés, kiírt játékok, valós idejű meccsek, ranked Elo-pontszám, ranglista. Telefonra optimalizálva.

- `index.html` — a weboldal
- `engine.js` — a "Gép ellen" mód engine-je (az `engine.html` worker-kódjának másolata)
- `vendor/gsap.min.js` — animációk
- `schema.sql` — adatbázis + szerveroldali játéklogika (Supabase)
- `schema2.sql` — bővítés: napi feladvány ranglistája, puzzle-értékszám a szerveren, barátok, kinézet
- `sw.js`, `manifest.webmanifest`, `icon-*.png` — telepíthető app (PWA)

A lépéseket, a nyerést és a pontszámítást a szerver ellenőrzi, a böngészőből nem lehet csalni. Csak az tud regisztrálni, aki ismeri az osztálykódot. Kívülállók a linkkel sem látnak semmit.

## 1. Supabase projekt (ingyenes)

1. Regisztrálj a [supabase.com](https://supabase.com) oldalon.
2. **New project**: adj meg egy nevet (pl. `amoba`) és egy adatbázis-jelszót, régiónak válaszd a **Frankfurt (eu-central-1)** szervert.

## 2. Adatbázis

1. A bal menüben nyisd meg az **SQL Editor**-t, és kattints a **New query**-re.
2. Másold be a `schema.sql` teljes tartalmát, majd kattints a **Run** gombra.
3. Új query: másold be a `schema2.sql` tartalmát, és futtasd (**Run**). Ez a `schema.sql` után jön, és nem törli az eddigi adatokat. Nélküle is megy az oldal, de a napi ranglista, a barátok és a szerveres puzzle-haladás nem működik (ezek akkor csak a böngészőben mentődnek).
4. Állítsd be a saját osztálykódodat (új query):

   ```sql
   update settings set invite_code = 'ide-a-sajat-kodod';
   ```

## 3. Belépés beállítása

**Authentication → Sign In / Providers → Email**: kapcsold **ki** a **Confirm email** opciót, majd mentsd el.

Erre azért van szükség, mert a belépés felhasználónévvel és jelszóval megy, e-mail nélkül.

## 4. Kulcsok az oldalba

**Project Settings → API** (vagy **Data API**). Két adat kell innen:

- **Project URL**
- **anon public** kulcs

Ezeket írd be az `index.html` elején ide:

```js
const SUPABASE_URL = '...';
const SUPABASE_KEY = '...';
```

> ⚠️ Csak az **anon public** kulcsot használd. A **service_role** (secret) kulcs teljes hozzáférést ad az adatbázishoz: soha ne kerüljön az oldalba, és ne add oda senkinek.

## 5. Közzététel (GitHub Pages, ingyenes)

1. A GitHubon hozz létre egy új repót, pl. `amoba`.
2. **Add file → Upload files**: töltsd fel az `index.html`-t, az `engine.js`-t, a `sw.js`-t, a `manifest.webmanifest`-et, a három `icon-*.png`-t és a `vendor` mappát (a mappát húzd be egészben).
3. **Settings → Pages → Branch: main / root → Save**.
4. Pár perc múlva elérhető ezen a címen: `https://<felhasználóneved>.github.io/amoba/`

## 6. Osztálytársak

Küldd el nekik a linket és az osztálykódot. Mindenki egyszer regisztrál (név, jelszó, kód), utána csak belép.

## Szabályok

- Szabad amőba: 5 vagy több egy sorban nyer.
- Hogy ki kezd (X), azt a sorsolás dönti el.
- Lépésenként 30 mp, 60 mp, 2 perc vagy korlátlan időkeret van, a kiíró választja. Ha valakinek lejár az ideje, az ellenfele igényelheti a győzelmet (korlátlan időnél ilyen nincs).
- Más játszmáit a lobbyban, az **Élő játszmák** listában a **Néz** gombbal lehet nézni.
- Ranked: Elo-pontszám, kezdőérték 1200, K = 32. A barátságos játék nem változtat a ponton.
- Lépés telefonon: első koppintás kijelöli a mezőt, második koppintás ugyanoda lerakja.

## Játékmódok

- **Gép ellen**: könnyű / közepes / nehéz, kapcsolható értékelő sávval. Nem számít a pontszámba. Mások élőben nézhetik.
- **Puzzle**: kikényszerített nyerés megtalálása. A gép a lehető legjobban védekezik. Ha a lépésed után már nincs biztos nyerésed, a feladvány elbukik. A **Megoldás** gomb megmutatja a jó lépést, és elmagyarázza, miért az.
  - **Napi feladvány**: mindenkinek ugyanaz, egy próbálkozás. Hétfő–kedd könnyű, szerda–csütörtök közepes, péntek–vasárnap nehéz. Sorozat (🔥) a megoldott napokból, napi ranglista idő szerint.
  - **Értékszám** mód: puzzle-Elo (kezdés 1200). A gép a szintedhez illő feladványt ad. Csak az első próbálkozás számít.
- **Elemzés**: lejátszott meccs visszanézése lépésenként. A gép minden állásnál megmutatja a legjobb lépést, magyarul elmagyarázza (felolvasva is), és jelöli a hibákat. A Profil → Meccsnapló listából is indítható.
- **Party**: szobát nyitsz, a 4 betűs kódot megadod a többieknek, vagy a lobbyban a **Beszáll** gombbal csatlakoznak, vagy a barátaidat meghívod. A megtelt vagy már induló szobába belépők nézőként követik a meccset.
  - **Mód**: Mindenki (2–4 fő, mindenki mindenki ellen), **2v2** (pontosan 4 fő, 1+3 az X, 2+4 az O csapat, közös jellel), **Bajnokság** (3–8 fő, kieséses tábla, páratlan létszámnál erőnyerő).
  - **Formátum**: Egy meccs / 3-ból 2 / 5-ből 3.
  - 4 vagy 5 egy sorban, klasszikus vagy képességekkel.

## Képességek

Meccs előtt mindenki titokban választ képességeket egy pontkeretből. A választás a meccs indulásakor derül ki. Minden képesség meccsenként egyszer használható. Nincs gyűjtögetés: mindenki ugyanabból a listából választ.

- **Pontkeret**: egy meccs 15, 3-ból 2 18, 5-ből 3 20 pont. Aki nem kezd, +1 pontot kap.
- **Sorozatban és bajnokságban** az egyszer már elhasznált képesség a sorozat (bajnokság) végéig nem választható újra.
- Képességgel nem lehet sort kirakni. A pajzsos kőre nem hat bomba, robbanás, átfestés, lopás és tolás.
- Az **ingyenes** képesség után még léphetsz.

| Képesség | Pont | Mit csinál |
|---|---|---|
| Jelölő | 1 | Megmutatja az ellenfelek legveszélyesebb pontját. Ingyenes. |
| Fal | 2 | Semleges követ tesz le, amit senki nem használhat. |
| Pajzs | 2 | Egy saját köved védetté válik. |
| Ugrás | 2 | Egy saját köved szomszédos üres mezőre lép. |
| Csapda | 2 | Rejtett csapda egy üres mezőn. Aki rálép, elveszti a kövét és a körét. Ingyenes. |
| Bomba | 3 | Eltüntet egy ellenfél követ vagy egy falat. |
| Köd | 3 | Egy 5×5-ös terület 2 körre eltűnik az ellenfelek elől. |
| Tolás | 3 | Egy ellenfél követ egy szomszédos üres mezőre tol. |
| Halasztás | 3 | Most passzolsz, a következő körödben két követ teszel le. |
| Dupla | 4 | Most két követ teszel le. A második kő nem teheti teljessé a sort. |
| Lopás | 4 | Elveszed egy ellenfél egyik még fel nem használt képességét. |
| Robbanás | 4 | Egy 3×3-as területről minden kő eltűnik, a tiéd is (a pajzsos marad). |
| Visszavonás | 4 | Az előző ellenfél utolsó lépését visszavonja, ő újra lép. |
| Fagyasztás | 5 | A következő játékos kimarad egy körből. |
| Csere | 5 | Egy saját és egy ellenfél kő helyet cserél. |
| Tükör | 5 | Az utolsó ellenfél-lépés tükörképére (a saját kövedhez képest) teszel követ. |
| Átfestés | 6 | Egy ellenfél kövét a sajátoddá festi. |
| Szellemkő | 6 | 3 körig láthatatlan követ teszel le. |

A party-szobák élőben, a Supabase csatornáján futnak, az adatbázist nem érintik és nem számítanak a pontszámba. A házigazda gépe vezeti a játékot: ha ő kilép, a meccs véget ér.

## Profil

- **Statisztika**: pontgörbe, nyerési arány X-ként és O-ként, átlagos meccshossz, leghosszabb győzelmi sorozat, gép elleni mérleg, egymás elleni eredmények.
- **Meccsnapló**: az utolsó 40 meccs, mindegyikhez **Elemzés** gomb.
- **Barátok**: felhasználónévvel jelölöd, ha ő is visszajelöl, barátok lesztek. Látod, ki van online, és meghívhatod a szobádba.
- **Kinézet**: emoji-avatar, szín, jelstílus (klasszikus / neon / csempe), plecsnik.
- **Alkalmazás**: telepítés a kezdőképernyőre, értesítések (új játszma, te jössz, meghívás). Az értesítés csak akkor jön, ha az app vagy a böngésző fut.
