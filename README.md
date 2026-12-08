# Interactive Video Learning

Interactive educational videos with timestamp-based knowledge checks.

A learner watches an embedded YouTube video. At moments the creator has marked, the video
pauses and a short question appears. A correct answer resumes the video. A wrong answer shows a
hint and offers to **replay the relevant section** before trying again. A progress track shows
the checkpoints, and a results screen summarises the learner's performance at the end.

```
watch embedded video → pause at timestamp → answer interactive quiz → get feedback and resume
```

The app is plain HTML, CSS and JavaScript. It has no build step, no framework and no server code.

---

## Running it

YouTube only plays embedded videos on pages served over `http://` or `https://`. If you
double-click `index.html` and open it as a `file://` page, YouTube shows **"Error 153"**. Serve
the folder in one of these ways:

**Option A: Python (already on most computers)**
```bash
cd interactive-video-learning
python3 -m http.server 8000        # on Windows: py -m http.server 8000
```
Then open <http://localhost:8000>.

**Option B: VS Code.** Install the *Live Server* extension, right-click `index.html`, and
choose **Open with Live Server**.

**Option C: put it online for free.** Push the folder to a GitHub repository and turn on
**GitHub Pages** (Settings → Pages → deploy from branch). You can also drag the folder onto
Netlify Drop.

An internet connection is needed to load YouTube and the Lexend font.

---

## Using it

### As a learner
1. On **Lessons**, open *The simple story of photosynthesis and food* (the built-in sample).
2. Press the big play button. The video pauses at each checkpoint and a question appears over it.
   On phones, the question appears under the video instead.
3. Answer with a click or with the keyboard: **1–6** or **A–F**, and **T/F** for true/false questions.
   - **Correct:** a chime plays, an explanation appears, and **Continue video** resumes playback.
   - **Wrong:** a short sound plays and a hint appears. Choose **Replay from 0:12** to rewatch that part
     (the question comes back when the video reaches it again), or **Try again now**. Options you
     already got wrong are crossed out.
4. The **Checkpoints** list and the bar under the video show your progress. Green means right on the
   first try, amber means right after a retry, and orange marks the next checkpoint. Click a
   finished checkpoint to rewatch its section.
5. At the end, the results screen shows your first-try score, the number of answers and replays,
   the time you spent, and a review of every question.

You can't skip past an unanswered checkpoint. If you drag the video beyond one, the video jumps
back and asks the question first.

### As a creator or administrator
1. Click **Create lesson**. Enter a title, a short description and a YouTube link (watch,
   `youtu.be`, embed and Shorts links all work), then press **Load**.
2. Play the preview. Pause just after an idea has been explained and press
   **+ Question at this moment**. You can also use **+ Add question** and type the time (`1:25`).
3. For each question, set:
   - the type: **multiple choice** (2–6 options) or **true/false**
   - the question text and an optional **image** (upload a file or paste an image link), with a
     description for screen-reader users
   - the **correct answer**, using the radio button next to it
   - a **hint** shown after a wrong answer, which should point to the part to rewatch without giving the answer away
   - an **explanation** shown after a correct answer
   - where the **replay section** starts. The default is 20 seconds before the checkpoint.
4. Use ▶ on a question card to play the 5 seconds before its checkpoint, so you can check the timing.
5. **Save lesson** checks your work first. For example, it catches a checkpoint set after the video
   ends, a missing correct answer, or a replay that starts after the question. **Save and preview**
   opens the lesson as a learner sees it.
6. **Export file** downloads the lesson as a `.json` file. Someone else can load it with
   **Import lesson file** on the Lessons page. `lessons/photosynthesis.json` is an example.

Lessons and scores are saved in the browser (`localStorage`). They stay on that computer and
browser. Use Export and Import to move them.

---

## How the proposal's features map to the app

| Proposal | Where it is |
|---|---|
| Embed YouTube videos and control playback | `js/player.js`, which uses the **YouTube IFrame Player API** (`playVideo`, `pauseVideo`, `seekTo`, `getCurrentTime`) |
| Pause at predefined timestamps | `js/learner.js`, `tick()`: checks the time every 200 ms and pauses at the next unanswered checkpoint |
| Multiple-choice and true/false questions | Question `type: "mcq" \| "tf"`, built in the editor and rendered by `showQuiz()` |
| Optional images in questions | Upload (resized automatically) or image link. The sample's second question has a diagram |
| Immediate feedback, replay the section, try again | `answer()`, `replay()`, `retry()` in `js/learner.js` |
| Simple audio feedback | `js/sound.js`: synthesised with the Web Audio API, so no sound files are needed. Mute it in the top bar |
| Visual quiz overlays and animations | `css/styles.css`: the overlay pops in, wrong answers shake, the next checkpoint pulses, the score ring fills, and confetti falls for scores of 80% or more |
| Progress indicator | Checkpoint markers on the timeline and the Checkpoints list |
| Final results screen | `#/results/<id>`: score, stats, review, rewatch links |
| Creator enters link, timestamps, questions, answers | **Create lesson** (`js/editor.js`) |

Multimedia used: embedded video, text, images (raster and SVG), CSS and canvas animation, and
synthesised sound.

---

## Project structure

```
index.html             Page structure for all four screens
css/styles.css         All styling (light and dark mode, phone layouts)
js/utils.js            Helpers: time format, YouTube link parsing, dialogs, toasts, icons
js/sound.js            Audio feedback (Web Audio API)
js/sample-lessons.js   The built-in sample lesson
js/store.js            Saving lessons and results; lesson format and validation
js/player.js           One player interface for YouTube and direct .mp4 files
js/learner.js          Learner mode: checkpoints, quiz, feedback, replay, results
js/editor.js           Creator mode: lesson editor with preview player
js/app.js              Routing, lesson library, results screen
lessons/photosynthesis.json   Example lesson file (import format)
```

### Lesson file format
```json
{
  "title": "The simple story of photosynthesis and food",
  "video": { "type": "youtube", "id": "eo5XndJaz-Y" },
  "duration": 241,
  "questions": [
    {
      "time": 28,
      "type": "mcq",
      "prompt": "Carbohydrates are built from atoms of which three elements?",
      "options": ["Carbon, nitrogen and oxygen", "Hydrogen, oxygen and nitrogen",
                  "Carbon, hydrogen and oxygen", "Carbon, hydrogen and phosphorus"],
      "answer": 2,
      "hint": "Listen again to what carbohydrates contain…",
      "explanation": "Carbohydrates make up about 60% of the food we eat…",
      "replayFrom": 12,
      "image": "",
      "imageAlt": ""
    }
  ]
}
```
`time` and `replayFrom` are in seconds. `answer` is the index of the correct option. For
true/false, `0` means True and `1` means False.

---

## Known limits and ideas for a next version

- **Storage is per browser.** A real deployment would save lessons and results to a database, so
  teachers can publish lessons and see their class's results.
- **No login.** Anyone using the page can create and edit lessons. A next step is creator accounts
  with a separate learner view.
- **Some videos can't be embedded.** If a video's owner has disabled embedding, YouTube refuses to
  play it and the app explains why. Choose another video.
- **Mobile autoplay.** Some phones block programmatic play. If nothing starts, the app asks the learner
  to tap the video's own play button.
- **Ideas:** more question types (fill in the blank, ordering), a per-checkpoint time limit, an
  analytics view showing which checkpoints most learners miss, and captions or transcripts shown
  next to the question.

## Credits
- Sample video: *The simple story of photosynthesis and food*, TED-Ed, lesson by Amanda Ooten,
  embedded from YouTube (`eo5XndJaz-Y`). The quiz questions, hints and explanations in the sample
  are original, and the checkpoint times follow the video's English subtitles.
- YouTube IFrame Player API: <https://developers.google.com/youtube/iframe_api_reference>
- Font: Lexend (Google Fonts, SIL Open Font License).
