# The Social Concerns Project app

A web app for https://urconcern.blogspot.com. Articles come straight from Blogger, so keep writing there; nothing here needs changing for a new article.

- `index.html`, `styles.css`, `app.js`: the app. Topics are the `TOPICS` list at the top of `app.js`.
- `sw.js`: lets it open without internet.
- `data/videos.json`: the video list, refreshed every 6 hours by `.github/workflows/site.yml`.

To put it online: in the repository's Settings, Pages, set Source to "GitHub Actions".

The "ਇੱਥੋਂ ਸ਼ੁਰੂ ਕਰੋ" list on the home page is `data/start.json`.

The book slider on the home page is `data/books.json`; its front covers are in `books/`. To add a book, put its cover there and add a line to the list.
