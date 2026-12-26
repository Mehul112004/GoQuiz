# GoQuiz · Setup, testing and deployment

GoQuiz runs one host and up to 100 participants per room. The host and players open the same website. Participants only need a name. No one needs a GoQuiz account.

**Current status** — Built locally in `~/Mehul/goquiz` on this Mac. No Cloudflare login or deployment has been performed. The frontend uses React, TypeScript and Vite. One Cloudflare Worker serves the site and routes WebSockets to a SQLite-backed Durable Object per room.

## 1. Try it on this Mac

Open Terminal. The default shell on this Mac uses Node 20, so select the already installed Node 26 for this terminal session. Repeat the first two lines in every new terminal window.

```sh
cd ~/Mehul/goquiz
export PATH="/opt/homebrew/opt/node@26/bin:$PATH"
node -v
npm run dev
```

Dependencies are already installed. For a fresh checkout, install Node 26 and run `npm ci` once before `npm run dev`. The project includes a lockfile and an `.nvmrc`. If you use nvm, run `nvm install` in the project directory instead of the Homebrew PATH line.

1. Leave Terminal running. Open [GoQuiz on this Mac](http://127.0.0.1:8787) or the address printed by Wrangler.
2. Select **Host a quiz**, **Add practice quiz**, then **Open lobby**. Use **New quiz** first only if you want to clear a previous draft.
3. Open the same homepage in a separate private browser window. Enter the six digits, select **Continue**, type a nickname and select **Join quiz**. Players can pick an emoji above the name field and optionally type a phone number after their name.
4. Back in the host window, select **Start quiz**. Select **Share quiz link** in the host bar to see the join link and QR code. This button stays visible throughout the game. In the player window, pick an answer, change it, then press **Submit answer**. Refresh the player page to verify that the submitted answer is saved. Only submitted answers count, and speed points use the submission time.
5. Let the timer expire or choose **Close & reveal** on the host. Choose **Next question** to continue directly, or **Show leaderboard** to share the rankings first. Try **Large text** or **Aa** on mobile.
6. **Show leaderboard** works after any reveal, including the last one. It shows ranks and points, with gold, silver and bronze trophies for ranks 1, 2 and 3. Equal scores share a rank.
7. Choose **Finish quiz** after the last question or **End quiz** to stop early. Participants see a message asking them to return to the session. Only the host can open **Results** or **Download results**. Time taken is the sum of the times from each question opening to receipt of that player’s first submission, including wrong answers. Skips add no time. Ending during an open question discards its score and time. Results use only completed questions.
8. **Play again** clears scores and times in the same room. Use the GoQuiz logo to go home, then **Return to a recent room** to recover a session from the same browser.

Use Control-C to stop the simulator. Restart `npm run dev` after editing the frontend. The command builds the site and serves it together with a local Cloudflare runtime.

**Phone testing** — The default local address and its QR code work only on the computer hosting the simulator. For an actual phone test, use the deployed HTTPS link in section 4. A phone-sized browser preview on the Mac is enough to check layouts before deployment.

## 2. Check the build and multiplayer behavior

Keep the simulator running on port 8787. In a second Terminal window, run the following commands. None publish the site.

```sh
cd ~/Mehul/goquiz
export PATH="/opt/homebrew/opt/node@26/bin:$PATH"
npm test
npm run test:expiry
npm run test:live -- 60 20
npm run test:live -- 100 20
npm run check
```

- The unit tests cover all four import formats, validation, scoring and the configured 48-hour lifetime.
- The expiry test runs a separate simulator with a 1.5-second clock. It verifies that a room becomes inaccessible and its code can be reused. Production code remains unchanged.
- The live tests use real WebSocket connections on loopback. They exercise timed and early reveals, duplicate answers, reconnects, the leaderboard, rematches, moderation and the player limit. The first question takes five seconds. Allow each test to finish.
- The final command type-checks the code, builds the frontend and performs a Wrangler deployment dry run. Look for `--dry-run: exiting now`. The bundle size label in that output is an estimate.

These are local checks. Rehearse once on the public address with several real phones before a live event.

## 3. Sign in to Cloudflare when ready

Use [Cloudflare's dashboard](https://dash.cloudflare.com/) to sign in to your account or create one. Keep **Workers Free**. You do not need to buy a domain, order a server, create a separate database, or paste an API key into a file.

Run the following commands in Terminal.

```sh
cd ~/Mehul/goquiz
export PATH="/opt/homebrew/opt/node@26/bin:$PATH"
npx wrangler login --use-keyring
npx wrangler whoami
```

Wrangler opens the Cloudflare authorization page in your browser. Verify the account, review the permissions and approve the connection there. The keyring option uses the operating system's credential store. If the browser callback fails, use `npx wrangler login --device --use-keyring` and follow the prompts. [Wrangler authentication reference](https://developers.cloudflare.com/workers/wrangler/commands/general/)

Confirm the correct account appears in the output. If several accounts are listed and Wrangler asks which one to use, choose the free account. You can select it for this terminal session with `export CLOUDFLARE_ACCOUNT_ID="your-account-id"`. No other credential is required for interactive deployment. Keep passwords and tokens out of the source, Git and all VITE_ variables. To sign out later, run `npx wrangler logout`.

## 4. Publish only when ready

Confirm the account does not already have an unrelated Worker named **goquiz**. If it does, change the top-level name in `wrangler.jsonc` to an unused name before deploying. The next command publishes the app.

```sh
npm run deploy
```

The script builds the app, uploads the static site and Worker, and applies the included SQLite Durable Object migration. Keep the ROOMS binding and v1 migration in the configuration. If prompted, choose a free workers.dev account subdomain. Copy the exact HTTPS URL printed by Wrangler. The usual format is `https://goquiz.<your-subdomain>.workers.dev`. [Cloudflare deployment guide](https://developers.cloudflare.com/workers/get-started/guide/) · [Included address](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/)

Open that URL as host, start the practice lobby, and scan its QR code from a phone. Test one full game, including turning Wi-Fi off and back on to check recovery. The laptop can now host a quiz over the internet. You can stop the local simulator. Local rooms and browser drafts do not transfer to the deployed site. Use **Save CSV** locally and import the file on the deployed site to move questions.

For future updates, run the tests and `npm run deploy` again from the same folder and account between events.

## 5. Prepare questions

- Add a title and set **Seconds per question** (5 to 300, default 20). This timer applies to all questions, including new ones and imports. It overrides file timers. Older drafts start with the first question’s timer. Consider 30 to 60 seconds for a group that needs more reading time.
- Choose **Add trial question** to start with an editable warm-up, or tick **Trial question** on any question. Every submitted answer is correct. Practice rounds use the quiz timer and show votes, but do not contribute to points, correct counts or time taken. GoQuiz CSV files use `*` in the Correct column for trials.
- Set **Minimum points** and **Maximum points** for each correct answer. The default range is 0 to 100. The server awards the minimum plus the fraction of the difference corresponding to the time left when it receives the submission, rounded to the nearest whole point. Halfway through the default timer, a correct answer earns 50 points. Set equal values to turn off the speed bonus. Wrong and missed answers earn zero.
- Type questions and mark the correct answer with its radio button. Each question has two to four choices and an optional explanation.
- Alternatively, choose **Import questions**. The app reads a file under 5 MB locally. A quiz can have up to 60 questions. Review the answers and fix incomplete items before opening the lobby.
- For Excel or CSV, use [the example CSV](public/example.csv) or [the sample workbook](tests/fixtures/quiz.xlsx). Use the first sheet, no formulas, one question per row. Use A, B, C or D for Correct. Leave C and D empty for a two-answer question.
- You can also upload an AhaSlides Excel template with its instructions and unused numbered rows intact. Fill in two to four choices per question. Enter one answer column number in **Correct answer(s)**. GoQuiz uses the quiz timer and point settings for all questions.
- For Word, use [the sample DOCX](tests/fixtures/quiz.docx). Use plain numbered paragraphs, one option per line and a marked answer. Legacy Word 97–2003 DOC support is intended for ordinary text. If the document is protected or contains elaborate formatting, save a plain DOCX or use the spreadsheet template.

```text
1. Which planet is known as the Red Planet?
A) Venus
B) Mars
C) Earth
D) Saturn
Answer: B
Seconds: 30
```

## 6. Costs, access and retention

The lobby and leaderboards show names and selected emojis. Phone numbers entered after names are kept separately and included in the host’s **Download results** CSV. Keep that file private. Downloaded copies remain on your device after the room expires.

At 60 players and 20 questions, a full quiz generates 1,200 answers. Two to three such games a week are a reasonable target for the current free plan. Usage is shared with other apps on the account. Check **Workers & Pages** in the Cloudflare dashboard after the rehearsal. Stay on Workers Free. Exceeding limits can interrupt a game. Cloudflare can change its quotas. [Workers limits and pricing](https://developers.cloudflare.com/workers/platform/pricing/) · [Durable Objects quotas](https://developers.cloudflare.com/durable-objects/platform/pricing/)

Anyone who knows the public website can create a room. Share the join link or QR code, keep the host browser private, and use **Lock room** when everyone is in. A returning player can reconnect while the room is locked. A new arrival in an unlocked game waits until the next question. If a host disconnects, the timer still finishes and the room waits for the host. Keep the original browser and its site data until the event is over.

The server denies access 48 hours after room creation and schedules a cleanup alarm. Rematches do not reset the expiry. Cleanup can be delayed if the service is unavailable. Browser drafts expire 48 hours after their last edit. Expired local entries are removed while the app runs or when it next opens. Exported files remain yours. Provider recovery copies can outlast app expiry. [Cloudflare storage recovery](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/)

## Future improvement · A GoHappy Club web address

**Current decision** — Keep the entire app on Cloudflare Workers Free at the included `workers.dev` address. The current deployment needs no changes to Hostinger or DNS.

If a branded address becomes useful, consider serving the Vite frontend at `quiz.gohappyclub.in` on the existing Hostinger Premium plan. Keep the API, live WebSockets, scoring and 48-hour room storage on Cloudflare. [Hostinger’s managed hosting limits](https://www.hostinger.com/support/hostinger-node-js-limits-for-web-and-cloud-plans/) rule out accepting inbound WebSockets on that plan.

Before adopting this option, verify that AWS Route 53 still manages the domain, confirm that the subdomain is unused, and check that hosting, HTTPS and DNS will add no cost. Limit DNS changes to the new quiz record. Leave the nameservers, main site and admin site unchanged.

The app currently connects to its own origin. A split deployment would need explicit HTTPS and WebSocket endpoints, CORS for the quiz site, and WebSocket origin checks. Test QR invitations, reconnects, scoring and expiry on the new address before using it at an event.
