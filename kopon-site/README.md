# Kop On! website

The website for the **Kop On!** Liverpool FC podcast. It builds itself from the
podcast's RSS feed and runs on Netlify.

- **Home**: the latest episode with a real audio player, recent episodes, live LFC headlines and the community link
- **Episode pages** (`/episodes/<name>/`): player with skip back and forward, playback speed and resume-where-you-left-off; show notes where timestamps like `12:34` are clickable; a discussion thread for every episode
- **All episodes** (`/episodes/`): instant search
- **Latest LFC news** (`/news/`): headlines from 13 sites (BBC Sport, the Guardian, the Athletic, the Liverpool Echo, This Is Anfield and more), with clickbait filtered out, refreshed automatically
- **Top stories**: the five stories most sites are covering, each with a short summary, above the news on the home page and the news page. You can rewrite, hide or pin them at `/editor/`
- **Stats** (`/stats/`): Liverpool's next five matches (each with a preview page: talking points, form, team news, both teams' line-ups from their last match, Pick your team with the fans' XI so far, season numbers, head to head and a match thread), recent results (each with a match page: shot map, chance quality (xG), momentum, key numbers and line-ups), the Premier League and Champions League tables, how Liverpool compare with every Premier League team (including xG), player stats by competition (including xG, xA and key passes; tap any heading, including Pos, to sort) and the league's top scorers
- **Live match centre** (`/live/`): every Liverpool match as it happens (score, action, live stats, a live shot map, chance quality and momentum, and line-ups with faces), updating itself every 30 seconds, plus a LIVE strip on every page during matches
- **Articles** (`/articles/`): a Kop On! article written each night from the day's news and what fans are posting, saved as a hidden draft for you to approve before it goes live
- **Fan zone** (`/fans/`): visitors pick their XI for the next match on a pitch with the players' faces and compare it with the fans' combined XI, with a flip-out tab showing the opposition's predicted line-up. After each match they rate the players out of 10 and pick a player of the match, and you can publish Kop On's official ratings alongside
- **Community** (`/community/`): forum rooms plus the episode threads
- **YouTube Shorts**: clips from your channel appear automatically on the episode they were posted after
- **Automatic updates**: publish an episode on Spotify for Creators and the site rebuilds itself within about 15 minutes

All the old episode addresses (for example `/episodes/rio-the-hero/`) still work.

---

## One-time setup (about 15 minutes)

### 1. Put the code on GitHub

Netlify needs the code in a Git repository to rebuild the site by itself.

1. Create a free account at <https://github.com> and click **New repository**. Name it, for example, `kop-on-website`, and choose **Private**.
2. On the new repository's page, click **uploading an existing file**. Drag in the whole **`kopon-site`** folder, then click **Commit changes**. If you've built the site on your computer, leave out any `dist` folder: Netlify makes its own.

### 2. Connect it to your Netlify site

1. In Netlify, open your site (**kop-on-podcast**).
2. Go to **Site configuration (called "Project configuration" in newer Netlify) → Build & deploy → Continuous deployment → Link repository** and pick the GitHub repository.
3. Set **Base directory** to `kopon-site`. Netlify reads the rest of the build settings from `netlify.toml`. If it asks, use build command `npm run build` and publish directory `dist`.
4. Click **Deploy**. After a minute or so the new site is live.

### 3. Turn on automatic rebuilds

1. In Netlify, go to **Site configuration → Build & deploy → Continuous deployment → Build hooks → Add build hook**. Name it `New episode`, choose your main branch and save. Copy the URL it gives you.
2. Go to **Site configuration → Environment variables → Add a variable**. Set the key to `BUILD_HOOK_URL` and paste the URL as the value.
3. Go to **Deploys → Trigger deploy → Deploy site** so the change takes effect.

From then on, a small scheduled function (`check-new-episode`) looks at your podcast feed every 15 minutes:

- **New episode:** it rebuilds the site straight away.
- **Edited episode** (title, notes and so on): it rebuilds within 3 hours.
- **Otherwise:** it rebuilds about once a day, to keep the built-in headlines fresh.

If builds ever keep failing, it backs off to **at most 8 builds a day** (plus up to 3 on the day a new episode comes out), so it can't burn through your free build minutes.

To check it's working, open **Logs → Functions → check-new-episode** in Netlify to see what it decided, or click **Run now**.

### 4. Switch on comments and the forum (free, with Disqus)

Until you do this, discussion areas show a friendly "opens soon" panel.

1. Go to <https://disqus.com>, click **Get started**, then **I want to install Disqus on my site**.
2. Set **Website Name** to `koponpodcast` (or similar). This becomes your *shortname*. Pick any category, then choose the free **Basic** plan.
3. On the platform list, skip to the bottom and choose **I don't see my platform listed** (or **Universal Code**). You don't need to paste any code, because the site already has it. Finish the setup.
4. In Disqus, go to **Settings → General**. Check the **Shortname** and set **Website URL** to `https://koponpodcast.com`. Under **Settings → Advanced**, add `koponpodcast.com` to **Trusted Domains**.
5. In Netlify, add an environment variable: `DISQUS_SHORTNAME` = your shortname. Then go to **Deploys → Trigger deploy**.

Visitors can sign in with Google, Facebook, X or a Disqus account, or post as guests if you allow it in Disqus's settings. You moderate from disqus.com or the Disqus app. The free plan shows Disqus adverts and uses tracking cookies, so the site asks visitors to press **Show the discussion** first and remembers their choice.

**Alternatives:** Cusdis (free, no ads, no logins, up to 100 approved comments a month: set `CUSDIS_APP_ID`) or Hyvor Talk (paid, no ads: set `HYVOR_WEBSITE_ID`).

Every episode gets its own thread automatically, and so does every match preview. The forum rooms (The Terrace, Transfer Talk, Matchday) are set in `site.config.mjs`.

### 5. Add your football data keys (for the Stats page)

The Stats page works without any keys, using ESPN's free data. Two keys add more:

| Netlify environment variable | What it adds | Where to get it |
| --- | --- | --- |
| `FOOTBALL_DATA_KEY` | Official Premier League and Champions League tables, and the top scorers | <https://www.football-data.org> (free) |
| `API_FOOTBALL_KEY` | Detailed player stats (key passes, dribbles, tackles, interceptions, duels, ratings) and extra injury news | <https://dashboard.api-football.com> (free: 100 requests a day) |

In Netlify, go to **Site configuration → Environment variables → Add a variable** for each, paste the key as the value, then **Deploys → Trigger deploy**.

**Never paste a key into any file on GitHub**: anyone can read the repository. Environment variables stay private.

If API-Football's free plan doesn't cover the current season, the build log says so and the player table is worked out from ESPN line-ups instead (goals, assists, shots, saves, cards, minutes and a Kop On rating).

### 6. Let yourself edit the top stories (optional)

The top five stories are picked and summarised automatically. To change them from your phone or computer:

1. **Make a GitHub token.** On GitHub, click your picture → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**. Name it `Kop On editor`, set **Expiration** to a year, choose **Only select repositories** and pick your website repository. Under **Repository permissions**, set **Contents** to **Read and write**. Click **Generate token** and copy it.
2. **Add three environment variables in Netlify:**
   - `GITHUB_TOKEN`: the token
   - `GITHUB_REPO`: your repository, like `yourname/kop-on-website`
   - `EDITOR_PASSWORD`: a password you choose. Make it long (four or five random words is ideal): it unlocks the top-stories editor and your official ratings. Wrong guesses are limited to 12 an hour.
3. **Trigger a deploy**, then open `https://koponpodcast.com/editor/`.

Type your password and you'll see the five automatic stories. You can rewrite a headline or summary, hide a story, or pin your own (with an expiry time). Press **Save**: the site rebuilds with your changes within about two minutes. Your edits are saved in `content/top-stories.mjs` in the repository.

The editor expects the website files inside a `kopon-site` folder in the repository, which is how you uploaded them. If you ever move them to the top level, add `GITHUB_FILE` = `content/top-stories.mjs`.

**Publishing a draft article yourself.** Each draft's private preview page has a **Publish** button at the top, in the yellow "Draft" box. Type your editor password (the same `EDITOR_PASSWORD`), press **Publish** and confirm: the article goes live at its normal address in about two minutes. It uses the same three Netlify settings as the editor, so there is nothing extra to set up. The button only appears on private preview pages, needs the password, and only works for the draft whose preview link you are on. If the article still has a problem (for example a summary that is too long), it won't publish and tells you why.

---

## The fan zone (`/fans/`)

**Next match preview:** under Pick your XI, the fan zone sizes up the next opponent: their last five results (with xG for and against and who scored), how they play (their **strengths and weaknesses**, each rated Very strong, Strong, Weak or Very weak, and their **style of play**: see below), and their five most dangerous players (Opta numbers and percentiles for Premier League clubs, or what they did in their last five matches otherwise), with any injury news. It disappears once the match has been played and the next one takes its place.

The opposition's badge and name sit under the heading and change with each new opponent.

**Strengths, weaknesses and style** are Kop On's own analysis, comparing the opponent with every other club in the Premier League (or, for a club from outside it, the Champions League) this season:
- **What's rated:** creating chances, finishing, counter-attacks, set pieces, crosses, through balls, headers, coming from behind, keeping chances down, defending set pieces, counter-attacks, crosses, headers and long shots, keeping shots out, protecting a lead, and discipline.
- **How a label is earned:** a team has to stand well apart from the rest, both by rank and by distance from the average. *Very strong* or *Very weak* means the top or bottom 15% and at least 1.3 standard deviations from the average. *Strong* or *Weak* means the top or bottom 30% and at least 0.75. Up to four of each are shown, and "nothing stands out" is a possible answer.
- **Too few to judge:** through balls and goals from long range are rare, so they only count after at least 3 for the team.
- **Style of play:** up to six things they do, not how well they do them. Examples are "Keep the ball", "Press high", "Play it short", "Cross a lot", "Consistent first eleven" and "Dangerous late on", each with the number behind it.

The numbers come from ESPN's match commentary and stats, plus Fantasy Premier League starts. The full table of numbers is under **All the numbers**.

There's nothing to set up: fans' picks and ratings are saved in **Netlify Blobs**, the storage every Netlify site has built in. On a fan site this size it should stay well within Netlify's free allowance; you can check usage under **Usage & billing** in Netlify.

- **Pick your XI** (`/fans/lineup/`) is always for Liverpool's next match and closes at kick-off. After the match the site moves on to the following one by itself.
- **Player ratings** open for each of the last five matches and close 7 days after the match. The results stay up. **Tap a player's face or name** (in the rating form or the results, on the fan zone page or the match page) to open his pop-up first: his numbers from that match (the full Opta breakdown for Premier League matches, the basics for cup and European ones), his stats wheel, his season and Compare. Close it and you're back at his row, ready to rate him. A small *i* on each face shows it can be tapped.
- **Share my ratings:** once a fan has saved their ratings, a Share my ratings button appears. On phones it sends a picture of their ratings (the Kop On! badge, the match, their player of the match, every mark in its colour and their team average) with a link back to the page. On a computer the picture downloads and the ratings are copied as text, ready to paste.
- **Your official ratings:** open any ratings page, scroll to **Kop On's official ratings**, and unlock it with your editor password (`EDITOR_PASSWORD`, the same one as the top-stories editor). Rate the players, add a note if you like, and publish. They appear on a "Kop On" tab for everyone. Once unlocked, that browser tab stays signed in for 12 hours; the page keeps a time-limited pass, never your password.
- **Fair play:** picks are anonymous. Each browser gets one vote per match and can change it until voting closes. No more than six different people can vote from the same internet connection in a day (enough for a house or a pub), and the connection is only stored in scrambled form. Wrong manager passwords lock that connection out for an hour after 8 tries.

**Player photos** are looked up automatically (FotMob first, then TheSportsDB, then Wikipedia) and refreshed every three weeks. A player with no photo shows their initials.
- **Wrong face or no face:** put your own picture in a `photos` folder inside `kopon-site`, named after the player, like `photos/virgil-van-dijk.jpg` (under 2 MB). Your photo always wins.
- **Using a web address instead:** add it to `playerPhotos` in `site.config.mjs`.
- **A note on copyright:** the automatic photos belong to their owners (FotMob's are agency photos). Showing them on a fan site is common, but it isn't licensed. If you'd rather not use them, set `photos: false` under `fans` in `site.config.mjs`, and only your own photos and initials will be shown. Photos from Wikimedia Commons are freely licensed but their licences ask for credit; the fan zone pages carry a general credit line linking to Wikimedia Commons. TheSportsDB is used through its free public key; if it ever stops answering, the other sources carry on.

## Updating the site with a new version of these files

1. On your repository's GitHub page, click **Add file → Upload files**.
2. Drag in the whole `kopon-site` folder from the new download. GitHub replaces the files that changed.
3. Click **Commit changes**. Netlify rebuilds the site in a minute or two.

Your top-stories edits (`content/top-stories.mjs`) are kept, unless the download has its own copy of that file and you drag it in too. In that case, upload everything except `kopon-site/content`.

## YouTube Shorts

Post a Short on the Kop On YouTube channel and it appears on the episode page within about 3 hours. It goes on the newest episode released before the Short, and teasers posted up to 12 hours before an episode count towards that episode. Nothing loads from YouTube until a visitor presses play.

To put a Short on a different episode, or hide one, edit `youtube` in `site.config.mjs`:

```js
extraShorts: { 'Rio the Hero!': ['https://youtube.com/shorts/abcdefghijk'] },
hideShorts: ['https://youtube.com/shorts/zyxwvutsrqp'],
```

## How the Stats page stays up to date

The site rebuilds:

- **as soon as each match finishes**: every 15 minutes the checker asks the live centre whether the match is over, and if the site doesn't have it yet it rebuilds straight away (usually within 15 to 20 minutes of the final whistle), so the result, its match page, the tables and the next preview appear. If that build fails, it tries again every 15 minutes for 45 minutes, then in the 3-hourly slots. The build also asks ESPN about any match that kicked off in the last 8 hours, because ESPN's fixture list can take a while to mark a match as finished. As a back-up, it still rebuilds 2¼ hours after kick-off
- **after every Premier League match, not just Liverpool's**: the 15-minute check compares the number of league games played in the Premier League's own table with the number in the site's table, and rebuilds once they differ and no other league match is still being played (it doesn't wait more than 3 hours for one), so the table, club pages and previews catch up. It waits at least 10 minutes after the last build (an hour if that build couldn't reach the Premier League's table, so a slow source can't cause a build every 15 minutes)
- **every 3 hours on the day before and the day of a match**, to pick up team news
- otherwise once a day

Each build only fetches matches it hasn't seen before. Earlier ones are remembered in `stats-cache.json` on the live site, so builds stay quick and API-Football's 100 requests a day go a long way (a normal build uses 0 to 5).

If every data source is down during a build, the page keeps the last good numbers and says so. If there have never been any, it shows a "back soon" note. The rest of the site builds as normal either way.

To check the sources, open the latest deploy log in Netlify (**Deploys** → the top one) and look for lines starting `stats:`.

The xG (expected goals) figures are Kop On's own estimate, worked out from where each shot was taken, using ESPN's match commentary. They're good for comparing teams, but they won't match Opta's numbers exactly.

## The live Premier League table

The Premier League table (on the Stats page, the Premier League stats page and in the "5th in the Premier League" lines) comes from the **Premier League's own table**, the same one premierleague.com shows (free, no key):

- **At build time** the site takes the Premier League's numbers and order, keeping ESPN's (or football-data.org's) club names and badges. If the Premier League can't be reached, or a club doesn't line up, the ESPN or football-data.org table is used as before.
- **On the page** the table updates itself from `/api/table` as soon as the page opens, then every minute while league matches are being played and every 10 minutes otherwise, only while the page is on screen. During matches, clubs that are playing get a red LIVE tag and a note under the table gives the scores. The Champions League and relegation colours stay with the positions. If `/api/table` can't be reached, or its clubs don't line up with the page's, the table built into the page stays as it is.
- `/api/table` (`netlify/functions/table.mjs`) is shared by Netlify's CDN: 30 seconds during matches, 2 minutes otherwise, so the Premier League is asked a couple of times a minute at most however many people are watching.

## Sharing any page

Every public page can be shared:
- **Header:** a **Share** button sits in the header. On phones it opens the phone's own share menu (WhatsApp, Messages, Instagram and so on) with the page's title and address. On a computer it copies the link and scrolls down to the share links.
- **Share this page:** every page ends with a block of buttons: the phone's Share button where there is one, Copy link, WhatsApp, X, Facebook, Bluesky, Reddit and Email. Articles keep their own "Share this article" block instead.
- **Private pages:** draft article previews, the editor and the "page not found" page have no share buttons.

## Changing things

Almost everything you'd want to change is in **`site.config.mjs`**:

| What | Setting |
| --- | --- |
| The "Welcome to Kop On!" text | `welcome` |
| Podcast app links (Spotify, Apple…) | `listen`; `featured: true` shows it as a button |
| Patreon link | `patreon` |
| Forum rooms | `rooms` |
| YouTube channel, Shorts per episode | `youtube` |
| Fan zone (matches to rate, voting days, photos on or off) | `fans` |
| Your own player photos | `playerPhotos`, or the `photos` folder |
| The site's main address | `siteUrl` |
| News sites | `news.sources` (each can have backup URLs) |
| How often the site refreshes without new episodes | `refreshHours` |
| Clickbait filter, extra words to block | `news.hideClickbait`, `news.extraClickbait` |
| Team, number of fixtures and results on the Stats page | `stats` |

Edit the file on GitHub (click it, then the pencil icon) and commit. Netlify rebuilds automatically.

The logo files are in `src/assets/img/`, colours and fonts are in `src/assets/site.css`, and page layouts are in `src/templates.mjs` (Stats pages: `src/stats-templates.mjs`).

## Checking the news feeds

Open `https://koponpodcast.com/api/news`. Under `sources`, each site shows `"ok": true` and a headline count, or the error it hit. If a site changes its feed address, update its URL in `site.config.mjs`. The page carries on with the other sites in the meantime.

## How it works

```
Spotify for Creators RSS feed ──► npm run build ──► static pages in dist/ ──► Netlify
          ▲                                                  │
          │                                                  ▼
check-new-episode (every 15 min) ─► build hook        /api/news (live headlines,
   compares feed with /site-status.json                 cached for 15 minutes)
```

- There are no npm packages to install or keep updated. The feed reader, the show-notes cleaner (which strips anything unsafe), the news merger, the top-stories picker and the stats code are all in `lib/`.
- Stats come from ESPN (fixtures, results, match stats, line-ups, injuries), football-data.org (tables, scorers) and API-Football (player stats, injuries). Each one is optional: if one fails, only its section is left out.
- **Team news** (injuries, doubts and suspensions on each match preview, in the line-up picker and in the opposition's predicted XI) comes from the Premier League's official Fantasy Premier League data for every Premier League club, Liverpool included, in every competition. It's free, needs no key, and is kept up to date by the Premier League. It shows each player's news line, his chance of playing (25/50/75%) and the date of the news. A player at 25% or less is left out of the predicted XIs. Premier League bans aren't counted in European or cup matches. For clubs from outside the Premier League (Champions League opponents) the lists come from ESPN and API-Football. While Fantasy Premier League is being updated (it goes offline briefly around each gameweek), the site keeps using the last list it fetched, for up to 3 days.
- Headlines are built into the pages, so they show instantly, and are then refreshed live from `/api/news`.
- If the podcast feed can't be downloaded, the build stops and Netlify keeps the current site online. It never publishes an empty site.

## Working on it locally (optional)

In the local preview, fans' picks are saved in a `.fans-store` folder instead of Netlify Blobs. Netlify installs its storage package (`@netlify/blobs`) by itself when it deploys.

Needs Node.js 18 or newer.

```bash
npm run build      # builds dist/ from the live feed
npm run dev        # preview at http://localhost:8888
npm test           # unit tests
python3 test/browser_test.py   # full browser tests (needs: pip install playwright)
```

To preview offline with the test data: `node test/build-fixture-site.mjs --port 8888 && node scripts/dev-server.mjs --fixtures --port 8888`.

## Search engines (SEO)

The site is set up to be found and understood by Google, Bing (which also powers DuckDuckGo, Yahoo and Ecosia), Brave and others:

- **A sitemap** (`/sitemap.xml`) lists every page, with each episode's artwork for image search, and `robots.txt` points to it. It's already submitted in Google Search Console and Bing Webmaster Tools.
- **IndexNow:** after every new build goes live, the 15-minute check tells Bing, Yandex and others which pages are new or changed, so new episodes appear there within hours instead of days. The key file (`src/static/e0c17130937fbfb6c3e05325380eec19.txt`) proves the site is yours. Turn it off with `indexNow: false` in `site.config.mjs`.
- **Every page** has its own title (ending "| Kop On! LFC podcast"), a description of up to 155 characters, a canonical address, social-sharing cards (episode pages use the episode's artwork) and structured data. That covers the podcast series, each episode (season, number, length, host), Kop On! as an organisation with its other profiles (Spotify, Apple, YouTube, Patreon, Facebook), and breadcrumbs.
- **One address:** visitors to the free Netlify address (koponpodcast-220d25.netlify.app) are sent to koponpodcast.com, so search engines see one site, not two.
- **The home page** has a short "About Kop On!" section describing the show.

To add another profile (Instagram, X, TikTok…), put its address in `sameAs` in `site.config.mjs`. If a search engine ever asks you to verify the site with a code, put the code in `verification` there.

## Episode artwork

Each episode's own artwork (from the podcast feed) appears beside it on the home page, on its episode page, in the episodes list, in the mini player and on phone lock screens. Netlify's free Image CDN serves small, fast copies (`[images]` in `netlify.toml`). If an episode has no artwork of its own, or it can't be loaded, the Kop On! logo is shown instead.

## Live match centre (/live/)

During every Liverpool match (all competitions ESPN covers: Premier League, Champions League, domestic cups) the **Live match centre** page shows:

- the score and match clock, with scorers;
- the latest action, written by the site from the match facts (goals and assists, cards, substitutions, VAR, half-time and full time), newest first, with Liverpool goals highlighted;
- live stats (possession, shots, shots on target, corners, pass accuracy, passes, saves, fouls, offsides, cards, tackles, interceptions);
- **both line-ups at once**, each on its own pitch with the club's badge and formation: side by side on a computer (home on the left), one under the other on a phone, with each team's substitutes underneath. Every player has his face (Liverpool's from the fan zone photos, everyone else's from the Premier League's own headshots, or initials if there's none), plus cards, goals and who came on and off;
- **match graphics**: a shot map (every shot where it was taken, sized by how good the chance was), a running chance-quality (xG) chart and a momentum chart (who was on top in each five-minute spell), with a list of every shot for anyone who can't see the pictures. They're worked out from the facts in ESPN's match commentary (where each shot was taken and what happened), never copied from it.

**Players in their real positions:** for Premier League matches, every starter is placed where the Premier League's own line-up puts him (it lists each row of the formation from right to left), so the pitch matches what Google and the Premier League show. For other matches (and the match pages and previews), ESPN only says defender, midfielder or forward, so the site reads ESPN's formation number the way Opta numbers it: 2 right back, 3 left back, 5 and 6 the right and left centre backs, 4 and 8 the left and right holding (or central) midfielders, 7 and 11 the right and left wide players, 10 the playmaker and 9 the striker.

**Starting positions after the match:** once a match is over, ESPN and the Premier League both show where players *ended* it (a midfielder who dropped to full back when the full back came off is shown starting at full back). So the live centre records each team's starting positions as soon as the line-ups are out, before the first substitution, in the site's storage (Netlify Blobs, `match-starts`), and the match page uses that record, as does the live centre for its 2 hours after the final whistle. Aston Villa v Liverpool (30 Dec 2026) came before this, so its starting positions are written down in `content/start-lineups.json` from the Premier League's pre-match line-ups. Earlier match pages without a record show the shape at the end of the match.

**Line-ups as soon as they're announced:** the clubs name their teams about 75 minutes before kick-off. For Premier League matches, if ESPN hasn't added them yet (it's sometimes late), the live centre takes them straight from the Premier League's own match data. ESPN's take over once it has them, because they also show goals, cards and substitutions as they happen. If the Premier League's data can't be reached, the page carries on with ESPN's as before.

**Match stats:** possession, xG, shots, shots on target, big chances (for Premier League matches, Opta's count from the Premier League's match data, big chances scored plus missed, so the team's total fits with each player's "big chances created"; for other matches, Kop On's own count of shots worth 0.3 xG or more, and the note under the stats says which), shots in the box, blocked shots, corners, passes, pass accuracy, crosses and long balls (completed out of all), tackles, interceptions, clearances, saves, fouls, offsides and cards. Each row has a bar split between the two clubs. In most rows, the better side's number is in its club colour: more is better, except fouls, offsides and cards, where fewer is. Blocked shots, long balls, clearances and saves aren't marked, as more is neither better nor worse. The colours come from ESPN and are lightened if needed so they're easy to read on the dark page. If both clubs play in similar colours, the away side uses its second colour.

**Player stats:** every player's numbers in the match so far, for either team. Minutes, goals, assists, shots (on target), xG, key passes (passes that led to a shot), xA (the xG of the chances he set up), fouls (committed and won) and saves for goalkeepers. Tapping a player also shows these in his pop-up, under "This match".

**Tap any player** on the line-ups (starters or substitutes, either team) to open his Premier League season in a pop-up: minutes, starts, goals, assists, xG and xA, and his stats wheel against every Premier League player in his specialist role (the same percentiles as the player pages; see **Specialist roles** below). During and after a Premier League match, the pop-up starts with **this match**, in large tiles grouped into **attack**, **passing and creating**, **defending**, **running with the ball**, and **goalkeeping** for keepers. That's about 30 of Opta's figures from the Premier League's own match data, such as shots, passes and final-third passes completed, key passes, big chances created, Opta's xA, tackles, interceptions, duels and aerials won, recoveries, touches, dribbles and carries into the box. Each shows completed out of attempted, and a percentage, where that applies. They come through the site's `/api/player-match`, which the CDN shares between everyone for 30 seconds. The Premier League doesn't publish running data (distance covered, sprints), so "running" means running with the ball. Type any other Premier League player's name in **Compare with…** to see the two side by side on one radar, with the better number in each row in white. A player who hasn't played in the Premier League this season (a reserve keeper, or someone from a European opponent) shows a short note instead.

It updates by itself every 30 seconds, about a minute behind real time, with no rebuild needed. The match stays on the live centre from 75 minutes before kick-off until **2 hours after the final whistle** (ESPN records the moment it's blown, so extra time and penalties are allowed for), then the page moves on to the next match. During that time a **LIVE strip** with the score appears under the menu on every page, and the "Live" menu item pulses red. Visitors can hide the strip for their visit. Outside match times the page shows the next match, and other pages don't contact the server at all.

How it works: `netlify/functions/live.mjs` (at `/api/live`) reads ESPN's free match data and returns a small summary. Netlify's CDN shares one copy between all visitors (20 seconds during play), so ESPN is asked only about three times a minute however many people are watching, and it stays well within the free plan. If ESPN is unavailable, the page keeps the last score and says "live updates are paused" until it's back. Nothing needs setting up.

The other football services aren't used for this: football-data.org's free plan has delayed scores and no line-ups, cards or stats, and API-Football's free plan doesn't cover the current season.

To try it locally, run `node scripts/dev-server.mjs --fixtures`. The test fixture replays a real match (Liverpool 0–1 Arsenal) through the 8 November 2026 fixture: open `http://localhost:8899/__now?t=2026-11-08T17:50:00Z`, then `/live/`.

## Match pages (/stats/matches/)

Every recent result on the Stats page links to its own page: the score and scorers, key numbers (possession, chance quality, shots, big chances and more), the same shot map, chance-quality and momentum charts as the live match centre, and both line-ups. At the bottom are **player stats** for both teams (minutes, goals, assists, xG, xA, shots, key passes, saves, fouls, offsides, cards and Kop On's automatic rating) and, for matches in the fan zone, the **player ratings**: fans can rate every Liverpool player there, and it counts as the same vote as on the fan zone ratings page. Pages are made for the last eight results, and each finished match is remembered in `stats-cache.json`, so it's only fetched once.

**Tap any shot** on a shot map (match pages, the live match centre, player pages, the team page and Compare) to see who took it, in which minute, what happened (goal, saved, missed, blocked or hit the woodwork, and whether it was a header or a penalty), its chance quality (xG), who set it up where that's known, and which match it was in on the season maps. Shots taken from the same spot are listed together, nearest your finger first. Each shot has a bigger tap area than its circle, can be reached with the keyboard (Enter opens it), and Escape or tapping elsewhere closes it. Who *blocked* a blocked shot isn't shown: neither ESPN's nor the Premier League's commentary records it.

Match previews also show **both teams' line-ups from their last match**, and the next match's preview has **Pick your team**, with a link to the picker and the fans' XI so far.

**Tap any player** on a line-up graphic to open the same pop-up as in the live match centre: on a match page (both teams, and the substitutes listed underneath), on a preview's last line-ups, and on the fan zone's opposition XI. On a match page it starts with his numbers from that match. For Premier League matches that's the full Opta breakdown in large tiles (attack, passing and creating, defending, running with the ball, goalkeeping). For cup and European matches it's the basics: minutes, goals, assists, shots, xG, key passes, xA, fouls and saves. Below that are his Premier League season numbers, his stats wheel and **Compare with…**. On previews and in the fan zone there's no single match to show, so it opens at his season. Each match is matched up with the Premier League's own match data once, and that link is remembered in `stats-cache.json`.

The player table on `/stats/` can be filtered by competition, and includes **xG** (the chance quality of a player's shots), **xA** (the chance quality of the shots he set up), **key passes** and **big chances**. Like the team xG, these are Kop On's own estimates from ESPN's commentary.

## Nightly articles (/articles/)

Each night a Claude scheduled task writes one Liverpool article from the day's news and the most popular fan posts, and saves it as a **hidden draft**:

1. It reads `https://koponpodcast.com/api/trends`, which gathers the day's Liverpool headlines (the same 13 news sites as `/news/`), the top posts on r/LiverpoolFC, the most-liked Liverpool posts on Bluesky and the most-watched Liverpool videos on YouTube.
2. It writes the article in its own words, links every source it used, credits any fan post it quotes, and never presents a rumour as fact.
3. It saves the draft and the site rebuilds. The draft lives at a private address (`/articles/preview/<code>/`) that isn't linked anywhere and that search engines are told to ignore.
4. It sends you the preview link. **Read it, and reply "publish" in that task's chat** to make it live at `/articles/<name>/`, or tell it what to change. Nothing is published without your say-so.

Published articles appear on the home page, the News page and `/articles/`, and go in the sitemap.

**Predicted XIs as a graphic:** in a match preview, a predicted XI written as its own paragraph, goalkeeper first, then each line of the formation separated by semicolons, players from right to left (for example `Alisson; Szoboszlai, Araújo, Jacquet, Tsimikas; Nyoni, Mac Allister; Frimpong, Wirtz, Barcola; Isak.`), is drawn on the same pitch as the fan zone's Pick your XI: faces, flags, shirt numbers and names, with the formation (worked out from the lines) above it. Tap any player for his pop-up. Under it, a **Pick your XI** button invites readers to pick their own (it names the next opponent while picks are open). Each name is matched to the squad by surname, full name or shirt name; a name that can't be matched still gets his place, with initials. Anything else with semicolons stays as ordinary text. The nightly task writes its previews this way.

### How they compare (weekly)

A second Claude scheduled task writes a weekly article in the **How they compare** series every Monday evening (18:41 UK time): one Liverpool player measured against his counterparts across the Premier League, using Opta's numbers from the Premier League's own match data. It picks a different player each week (not one from the last six), varies the positions, and checks every number with a script before publishing. Like the nightly articles, it goes live by itself and sends you the link; if it has any doubt, it saves a draft and asks you instead. It skips the off season (before the first gameweek and after the last), and it won't write a new one while an earlier one is still a draft waiting for you.

- **On the site:** series articles appear with the other articles, carry a "How they compare" label, and have their own section at the bottom of the Stats page, with a fourth card at the top. The section only appears once one has been published.
- **Tables:** any article can have a table, written in Markdown like `| Player | Shots |` then `|---|---:|` (a colon on the right lines the numbers up on the right). On phones the first column stays put while the rest scrolls.
- **The numbers:** `node scripts/opta-players.mjs --pos FWD` (or GK, DEF, MID) collects every Premier League player in that position with 300+ minutes, match by match, with all of Opta's figures, for the article to work from.
- **Adding a series:** series are listed under `articles.series` in `site.config.mjs`; an article joins one with a `series:` line.

### Reddit and YouTube

Without any keys, `/api/trends` uses the news sites, Bluesky and the official Liverpool FC YouTube channel.

**Reddit isn't available.** Reddit stopped giving out free access keys for this kind of use (new requests closed on 31 October 2026) and switched off its public RSS feeds on 13 November 2026, so r/LiverpoolFC is left out. The site and the nightly article work fine without it. If you already have Reddit app keys from before then, you can still add them in Netlify as `REDDIT_CLIENT_ID` and `REDDIT_CLIENT_SECRET`.

**YouTube (free, optional):** without a key the site uses the channels listed under `trends.youtubeChannels` in `site.config.mjs`. With a key it searches all of YouTube for the most-watched Liverpool videos.

1. Open <https://console.cloud.google.com>, create a project called `Kop On`.
2. Go to **APIs & Services → Library**, find **YouTube Data API v3** and click **Enable**.
3. Go to **APIs & Services → Credentials → Create credentials → API key**. Copy the key.
4. In Netlify, add the variable `YOUTUBE_API_KEY` and trigger a deploy.

To check the sources, open `https://koponpodcast.com/api/trends`: under `sources`, each shows `"ok": true` or the error it hit.

### Writing or editing an article yourself

Articles are Markdown files in `content/articles/`, named like `2026-12-04-headline-words.md`. The easiest way to start one:

```bash
node scripts/article.mjs new "Your headline"   # makes a draft and prints its private preview link
node scripts/article.mjs check                 # checks every article
node scripts/article.mjs publish <name>        # makes a draft live
node scripts/article.mjs unpublish <name>      # takes it back to a draft
```

Each article needs a title, a summary of up to 155 characters, 250 to 2,000 words and at least two linked sources. An article with a problem is left out of the build (the deploy log says why) and the rest of the site builds as normal.

## The Stats page (/stats/)

The page opens with buttons, each with a line of what's in it, that jump to its sections:
- **Player stats:** straight to the player table. Tap any player there (or in the squad and leaderboard on the Players page) and his page opens at his **stats wheel**, so it's on screen straight away.
- **Premier League stats:** opens the Premier League stats page (see Deep stats below).
- **Season stats:** the team first (the season so far, the Premier League and Champions League tables, how Liverpool compare with every club) and then the players (the player table, the top scorers). There are links to the team dashboard, every Premier League player, and Compare.
- **Previous matches:** every recent result with its xG. Each one opens its match page: key numbers, shot map, chance quality, momentum, line-ups, and player stats and ratings.
- **Next matches:** each upcoming match with the opponent's last five results, league position and main strength. Each opens a statistical preview, which includes **Know the opposition**: their form, strengths, weaknesses and style of play, and their top five players. Every upcoming opponent gets this report, not just the next one. Each opponent's recent matches are remembered between updates, so they're fetched once.

## Deep stats (/stats/team/, /stats/premier-league/, /stats/players/, /stats/compare/)

Linked from Season stats, four deeper sections. They are Premier League, apart from the player pages, which also cover the Champions League and the cups:

- **Team** (`/stats/team/`): first, **how Liverpool compare**: their Premier League numbers per match (points, goals, xG, shots, chances, pressing, possession, passing, crosses, set pieces, discipline) against the average Premier League team and the average Champions League team, plus a column for any Premier League or Champions League club you pick (the choice is kept in the address, so it can be shared). Then Liverpool's xG for and against in every match, shot maps for and against, when the goals come (every 15 minutes, against the league average), how much of each match Liverpool spend winning, drawing and losing, home and away, and **the expected table**: every team's points from the quality of their chances (each match is played out from its shots).
- **Premier League stats** (`/stats/premier-league/`): the **league table** at the top (tap a club for its page), then two tabs, kept in the address so a link opens the same one (`?comp=clubs` or `?comp=players`):
  - **Clubs:** all 20 clubs in table order with goals, xG and xG against per match, expected points and points. The old `/stats/clubs/` address forwards here.
  - **Players:** the leaderboard of every Premier League player (the same as on the Players page): attacking, creating, defending or goalkeeping numbers, filtered by position, club and minutes, sortable. **Tap any name** for his pop-up with his stats wheel.
- **Club pages** (for example `/stats/clubs/arsenal/`):
  - **Tiles:** table position, expected points, xG and xG against per match (with their league ranks), finishing and goals kept out.
  - **How they compare:** every per-match number Liverpool's team page uses (results, attack, defence, possession, passing, set pieces, discipline), with the club's rank among the 20 and the league average. ▲ and ▼ show better or worse than average.
  - **The same sections as Liverpool's team page:** match by match, shot maps for and against (tap any shot), when the goals come, winning/drawing/losing and home and away.
  - **The squad:** every player who has played in the league this season, most minutes first, with his role, minutes, starts, goals, assists, xG, xA, shots, key passes and xG+xA per 90. **Tap a name** for his pop-up: stats wheel against his role, season and Compare. On phones the names stay in place while the numbers scroll. Players under 450 minutes are greyed out.
  - The expected table on the team page links to each club's page. The squad comes from Fantasy Premier League; if it's ever missing for a club, the page says so.
- **Players** (`/stats/players/`): a page for every Liverpool player who has played in the league. Buttons at the top switch between **All comps**, **Premier League**, **Champions League** and **cups** (a competition he hasn't played in is greyed out). The page opens on the Premier League. The choice goes in the address (for example `?comp=cl` or `?comp=all`), so a shared link opens on the same one.
  - **Premier League:** Opta's numbers, a percentile "pizza" (stats wheel) comparing him with every Premier League player in his specialist role (450+ minutes; every player with league minutes gets one, and under 180 minutes it carries a very-small-sample warning), his shot map and his numbers match by match.
  - **All comps stats wheel:** the All comps tab has its own wheel of six measures: goals, xG, shots, assists, xA and key passes, per 90 minutes across every competition, against the league numbers of every Premier League player in his role (450+ league minutes). All six come from ESPN's match commentary, worked out the same way for every player, so it compares like with like (xG and xA there are Kop On's own estimates, so they differ a little from Opta's on the Premier League tab). There are no defending numbers for cup and European games, so it has no defending slices. Goalkeepers get a short note instead, because saves and goals-against numbers are only kept for the league. Small and very small samples carry a warning.
  - **All comps, Champions League and cups:** his games, goals, assists, shots, key passes and Kop On rating, his shot map for those games, and every match (on All comps and cups, each match says which competition it was in).
  - **No heatmaps:** there used to be a season heatmap, but the free data only gives a place on the pitch for shots, fouls and offsides (not touches), which was too thin to be a fair picture, so it was taken off. Touch-by-touch data (as on WhoScored, FotMob or Sofascore) is licensed and can't be copied onto the site.
  - **Leaderboard:** below the squad is a leaderboard of every Premier League player (also on the Premier League stats page). Tap any player's name for his pop-up (Liverpool players link to their pages): attacking, creating, defending or goalkeeping numbers, per 90 minutes or season totals, filtered by position, club and minutes, sortable by any column except club (Pos sorts goalkeepers, defenders, midfielders, forwards; tap again to reverse). The view is kept in the address, so a link can be shared.
- **Compare** (`/stats/compare/`): any two Premier League players side by side, with their radars, numbers per 90 minutes and shot maps. Players in different roles are each compared with their own role. Opened with just one player (for example from a player page's "Compare" link), it starts with his natural counterpart: someone in the same role, on the same side for full backs and wingers, from another club, with the most minutes (so Kerkez starts against another left back).
- **Top three:** tap any slice of a stats wheel, any measure name around it, or any row of the table beside it (on player pages, the All comps wheel and the player pop-up), to see the top three Premier League players in his role for that measure (450+ minutes; for measures where lower is better, such as xG against, the lowest), and where he ranks. Full backs whose side is known are measured only against that side (Kerkez against left backs and left wing-backs); everyone else against his whole role (wingers against all wingers, strikers against all strikers). **Tap any name in the list** to open that player's pop-up (stats wheel, season, Compare). The list is worked out afresh from the latest numbers each time, so this works whoever is in it. Escape, the × or tapping elsewhere closes it.

**Specialist roles:** every stats wheel, percentile, pop-up, comparison and scouting line compares a player only with players in the same role, not his whole position: **goalkeepers**, **centre backs**, **full backs and wing-backs**, **central and defensive midfielders**, **attacking midfielders**, **wingers and wide midfielders** and **strikers**. A player's role is the one he has started in most in the Premier League this season, taken from the Premier League's own line-ups. Each line-up comes with the formation row by row, so the ends of a back four or five are full backs, a back three is all centre backs, the ends of a five-man (or four-man) midfield behind a back three are wing-backs, other wide midfielders and the ends of a front three are wingers, the middle of the row behind a lone striker is an attacking midfielder, and the rest of the midfield is central. A player who has only been a substitute gets his role from the Premier League's description of his position. Players are matched by their Opta id, so it's exact. The rows are listed from right to left, so full backs and wingers also get their usual side (left or right) when at least two-thirds of their starts in that role were on one side. Each line-up is fetched once and remembered in `stats-cache.json` (about 10 seconds for a whole season the first time). If the line-ups can't be fetched, the remembered ones are used, and a player with no role at all is compared with his whole position as before. Each group's measures are the position's usual ones: defenders' measures for centre backs and full backs, midfielders' for central and attacking midfielders and wingers, forwards' for strikers.

**Dates of birth and ages:** every Premier League player's date of birth comes from the Premier League's own squad lists (one request per club, kept in `stats-cache.json` and refreshed weekly, or the next day when someone new has played; a player who has moved on is looked up on his own). Each Liverpool player's page shows "Born 7 November 2003 · age 23" under his name; every player pop-up shows his age (hover for the date); every club squad has an Age column; the Liverpool squad list shows ages too. Ages are worked out on the day. Wages and contract end dates aren't shown: no free source has them, and the figures on FBref come from Capology under licence, so they can't be copied onto the site.

Where the numbers come from:

- **Opta, through Fantasy Premier League** (free, no key): minutes, goals, assists, xG, xA, xG conceded, tackles, recoveries, clearances/blocks/interceptions, defensive actions, saves, creativity and threat, for every player, plus each Liverpool player's match-by-match numbers.
- **The Premier League's own line-ups and squad lists** (free, no key): where each player started, for the specialist roles, and every player's date of birth.
- **ESPN's match commentary**: every Premier League shot (where it was taken, who took it, who set it up and what happened), used for the shot maps, shots, key passes, big chances and the expected table. Shot-by-shot chance quality there is Kop On's own estimate, so the team page's xG won't match Opta's exactly.

Each finished match is fetched once and remembered in `stats-cache.json`; the match-by-match numbers are fetched again only when a gameweek finishes. If Fantasy Premier League is down (it is while each gameweek is being updated), the last numbers are used for up to 3 days.
