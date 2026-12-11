# KHAN MD — MASTER COMMANDS REFERENCE MANUAL
### POWERED BY MOAZZAM

All commands start with prefix `.` (configurable via `.setprefix`).

---

## 🌟 CATEGORY: MAIN MENU (`.mainmenu`)

| Command | Aliases | Description | Usage | Permission |
| :--- | :--- | :--- | :--- | :--- |
| `.mainmenu` | `.mm` | Main menu directory | `.mainmenu` | all |
| `.vv` | None | Process and resend supported regular photo, video and voice messages | `.vv` (reply to photo/video/audio) | all |
| `.autoreact` | `.reactauto`, `.autoreaction` | Enable, disable or check global Auto React status | `.autoreact [on\|off\|status]` | owner (toggle) / all (status) |
| `.autotyping` | `.typingauto`, `.typeauto` | Enable, disable or check global Auto Typing presence | `.autotyping [on\|off\|status]` | owner (toggle) / all (status) |
| `.automenu` | `.automationmenu` | Display automation commands directory | `.automenu` | all |

---

## ℹ️ CATEGORY 1: GENERAL & INFORMATION (`.infomenu`)

| Command | Aliases | Description | Usage | Permission |
| :--- | :--- | :--- | :--- | :--- |
| `.menu` | `.allmenu`, `.helpmenu` | Master dynamic categorized menu directory | `.menu` | all |
| `.infomenu` | `.generalmenu`, `.botmenu` | Information commands directory | `.infomenu` | all |
| `.help` | `.commands`, `.cmd` | Interactive help center for any command | `.help [command]` | all |
| `.ping` | `.p`, `.pong` | Check bot response latency & speed | `.ping` | all |
| `.alive` | `.status`, `.online` | Check bot online state & uptime card | `.alive` | all |
| `.info` | `.botinfo`, `.sysinfo` | View system specs & active commands | `.info` | all |
| `.owner` | `.creator`, `.developer` | View owner & developer contact details | `.owner` | all |
| `.runtime` | `.uptime` | View current system and bot process runtime | `.runtime` | all |
| `.speed` | `.latency` | Measure network latency and connection delay | `.speed` | all |
| `.system` | `.os`, `.hostinfo` | Display host machine OS & hardware specs | `.system` | all |
| `.getid` | `.myid`, `.chatid` | Get sender user ID and chat JID | `.getid` | all |
| `.profile` | `.me`, `.whois` | View user profile stats, balance, and level | `.profile` | all |
| `.botstats` | `.statsinfo` | Total commands executed & active groups | `.botstats` | all |
| `.version` | `.ver` | View current KHAN MD software version | `.version` | all |
| `.support` | `.supportgroup` | Get official support link and group | `.support` | all |
| `.repo` | `.github`, `.source` | Get official GitHub repository link | `.repo` | all |

---

## 🤖 CATEGORY 2: ARTIFICIAL INTELLIGENCE (`.aimenu`)

| Command | Aliases | Description | Usage | Permission |
| :--- | :--- | :--- | :--- | :--- |
| `.aimenu` | `.aihelp` | Display all AI commands | `.aimenu` | all |
| `.ai` | `.gpt`, `.gemini`, `.ask` | Ask questions to advanced AI assistant | `.ai [prompt]` | all |
| `.imagine` | `.dalle`, `.genimage` | Generate realistic AI artwork from prompt | `.imagine [prompt]` | all |
| `.analyze` | `.aiimage`, `.imgai` | Analyze quoted image using vision AI | `.analyze [prompt]` | all |
| `.translate` | `.tr` | Translate text into target language | `.translate [lang] [text]` | all |
| `.summarize` | `.summary` | Summarize long paragraphs or articles | `.summarize [text]` | all |
| `.rewrite` | `.paraphrase` | Paraphrase and polish sentences professionally | `.rewrite [text]` | all |
| `.explain` | `.clarify` | Explain complex topics in simple terms | `.explain [topic]` | all |
| `.code` | `.programmer` | Write, debug, and explain programming code | `.code [prompt]` | all |
| `.voice` | `.aitts` | Convert text into natural AI voice audio | `.voice [text]` | all |
| `.search` | `.aisearch` | Smart web AI search with cited answers | `.search [query]` | all |
| `.lyrics` | `.findlyrics` | Search full lyrics of any song | `.lyrics [song]` | all |
| `.clearai` | `.resetai` | Clear your active AI conversation session | `.clearai` | all |
| `.caption` | `.describe` | Generate creative social captions for images | `.caption [topic]` | all |

---

## 🎵 CATEGORY 3: MUSIC & AUDIO (`.musicmenu`)

| Command | Aliases | Description | Usage | Permission |
| :--- | :--- | :--- | :--- | :--- |
| `.musicmenu` | `.audiomenu`, `.songmenu` | Display all music commands | `.musicmenu` | all |
| `.play` | `.song`, `.music`, `.mp3` | Search, download and deliver playable MP3 audio directly to WhatsApp | `.play [song name]` | all |
| `.spotify` | `.sp` | Search songs and track details on Spotify | `.spotify [title]` | all |
| `.ytmp3` | `.ytaudio` | Download audio directly from YouTube link | `.ytmp3 [url]` | all |
| `.soundcloud` | `.sc` | Search songs on SoundCloud | `.soundcloud [title]` | all |

---

## 📥 CATEGORY 4: MEDIA DOWNLOADER (`.downloadmenu` / `.download`)

| Command | Aliases | Description | Usage | Permission |
| :--- | :--- | :--- | :--- | :--- |
| `.downloadmenu` | `.download`, `.dlmenu` | Display all downloader commands | `.downloadmenu` | all |
| `.ytmp4` | `.ytvideo` | Download video from YouTube link | `.ytmp4 [url]` | all |
| `.tiktok` | `.tt`, `.tik` | Download TikTok video without watermark | `.tiktok [url]` | all |
| `.instagram` | `.ig`, `.insta` | Download Instagram reels, photos & stories | `.instagram [url]` | all |
| `.facebook` | `.fb`, `.fbdl` | Download public Facebook video | `.facebook [url]` | all |
| `.pinterest` | `.pin` | Search or download Pinterest media | `.pinterest [url/query]` | all |
| `.twitter` | `.x`, `.tw` | Download videos or GIFs from Twitter/X | `.twitter [url]` | all |
| `.mediafire` | `.mf` | Download files directly from MediaFire link | `.mediafire [url]` | all |

---

## 🎨 CATEGORY 5: STICKER & IMAGE (`.stickermenu`)

| Command | Aliases | Description | Usage | Permission |
| :--- | :--- | :--- | :--- | :--- |
| `.stickermenu` | `.imagemenu`, `.smenu` | Display all sticker & image commands | `.stickermenu` | all |
| `.sticker` | `.s` | Convert replied image or short video to sticker | `.sticker` | all |
| `.emojimix` | `.mix` | Combine two emojis into custom sticker | `.emojimix 😎+🔥` | all |
| `.brat` | `.brattxt` | Generate viral Brat-style text stickers | `.brat [text]` | all |
| `.toimg` | `.photo` | Convert replied sticker into full image | `.toimg` | all |
| `.take` | `.wm`, `.steal` | Change sticker author name and pack pack | `.take [pack]` | all |
| `.tovideo` | `.mp4` | Convert animated sticker to video MP4 | `.tovideo` | all |
| `.toaudio` | `.tomp3` | Extract audio MP3 from replied video | `.toaudio` | all |
| `.imageTools` | `.removebg`, `.enhance`, `.blur`, `.crop`, `.circle` | Image processing & filter transformations | `.blur` / `.circle` | all |
| `.meme` | `.trigger`, `.wanted`, `.wasted`, `.jail` | Generate meme overlays on pictures | `.wanted [name]` | all |

---

## 👥 CATEGORY 6: GROUP MANAGEMENT (`.groupmenu`)

| Command | Aliases | Description | Usage | Permission |
| :--- | :--- | :--- | :--- | :--- |
| `.groupmenu` | `.gmenu`, `.adminmenu` | Display all group management commands | `.groupmenu` | all |
| `.groupinfo` | `.ginfo` | View group metadata, owner, members, links | `.groupinfo` | all |
| `.link` | `.grouplink`, `.revoke` | Retrieve or reset WhatsApp group invite link | `.link` / `.revoke` | admin |
| `.tagall` | `.everyone` | Mention all members in group with message | `.tagall [msg]` | admin |
| `.hidetag` | `.htag` | Send invisible tag notification to all members | `.hidetag [msg]` | admin |
| `.mute` | `.close` | Close group so only admins can send messages | `.mute` | admin |
| `.unmute` | `.open` | Open group so all participants can message | `.unmute` | admin |
| `.kick` | `.remove` | Remove mentioned participant from group | `.kick @user` | admin |
| `.add` | `.invite` | Add or send group invite to phone number | `.add [number]` | admin |
| `.promote` | `.admin` | Promote mentioned user to group admin | `.promote @user` | admin |
| `.demote` | `.unadmin` | Demote mentioned group admin to member | `.demote @user` | admin |
| `.setname` | `.setsubject` | Update group subject/name | `.setname [title]` | admin |
| `.setdesc` | `.setdescription` | Update group description | `.setdesc [desc]` | admin |
| `.poll` | `.vote` | Create an interactive WhatsApp poll | `.poll Question | Option1 | Option2` | all |
| `.invite` | `.invitelink` | Send group invite directly to user | `.invite [num]` | admin |

---

## 🛡️ CATEGORY 7: GROUP SECURITY & MODERATION (`.securitymenu`)

| Command | Aliases | Description | Usage | Permission |
| :--- | :--- | :--- | :--- | :--- |
| `.securitymenu` | `.protectmenu`, `.modmenu` | Display all security commands | `.securitymenu` | all |
| `.antilink` | `.protectlinks`, `.linkfilter` | Auto-detect & delete prohibited links with shared warning system (4 strikes = kick) | `.antilink on/off/status` | admin |
| `.antispam` | `.spamfilter`, `.spamblock` | Detect message flood (5 in 8s) & duplicate spam (3 in 15s), auto-delete & warn (4 strikes = kick) | `.antispam on/off/status` | admin |
| `.antibadword` | `.profanityfilter`, `.badwords` | Auto-detect abusive language & variations, delete message & warn (4 strikes = kick) | `.antibadword on/off/status` | admin |
| `.antiflood` | `.floodprotect` | Guard chat against rapid-fire spam attacks | `.antiflood on/off` | admin |
| `.antibot` | `.nobots` | Auto-kick other bots joined to the group | `.antibot on/off` | admin |
| `.welcome` | `.joinmsg` | Enable or disable welcome greeting on join | `.welcome on/off` | admin |
| `.goodbye` | `.leavemsg` | Enable or disable goodbye message on leave | `.goodbye on/off` | admin |
| `.warn` | `.strike`, `.givewarning` | Issue formal moderation strike to member (4 strikes = automated kick) | `.warn @user [reason]` | admin |
| `.warnings` | `.mywarnings`, `.strikes` | View cumulative moderation strikes and violation history | `.warnings [@user]` | all |
| `.resetwarn` | `.clearwarn`, `.unwarn` | Reset cumulative warning strikes and clear history | `.resetwarn @user` | admin |
| `.filter` | `.addbadword` | Add custom forbidden keywords to blacklist | `.filter [word]` | admin |

---

## 🎉 CATEGORY 8: FUN & ENTERTAINMENT (`.funmenu`)

| Command | Aliases | Description | Usage | Permission |
| :--- | :--- | :--- | :--- | :--- |
| `.funmenu` | `.joymenu` | Display all fun & game commands | `.funmenu` | all |
| `.joke` | `.funny` | Tell a random hilarious joke | `.joke` | all |
| `.quote` | `.motivate` | Inspiring quotes from famous personalities | `.quote` | all |
| `.fact` | `.didyouknow` | Fascinating and surprising world facts | `.fact` | all |
| `.truth` | `.t` | Get an intriguing Truth question | `.truth` | all |
| `.dare` | `.d` | Receive a bold Dare challenge | `.dare` | all |
| `.riddle` | `.puzzle` | Mind-bending riddle with hidden answer | `.riddle` | all |
| `.quiz` | `.test` | Trivia quiz questions to test your wits | `.quiz` | all |
| `.8ball` | `.fortune` | Ask the mystical 8-Ball any question | `.8ball [question]` | all |
| `.ship` | `.love` | Calculate love compatibility percentage | `.ship @user1 @user2` | all |
| `.reactions` | `.hug`, `.kiss`, `.slap`, `.pat`, `.dance`, `.highfive`, `.cry`, `.wink` | Animated reaction actions towards users | `.slap @user` | all |
| `.rate` | `.howmuch` | Rate user or item on scale from 1 to 100 | `.rate [name]` | all |
| `.flip` | `.coin` | Flip a coin: Heads or Tails | `.flip` | all |
| `.dice` | `.roll` | Roll a 6-sided gambling dice | `.dice` | all |

---

## 🔍 CATEGORY 9: SEARCH & INFORMATION (`.searchmenu`)

| Command | Aliases | Description | Usage | Permission |
| :--- | :--- | :--- | :--- | :--- |
| `.searchmenu` | `.findmenu`, `.querymenu` | Display all search commands | `.searchmenu` | all |
| `.wiki` | `.wikipedia` | Search Wikipedia articles & summaries | `.wiki [query]` | all |
| `.google` | `.g` | Google search results with direct URLs | `.google [query]` | all |
| `.weather` | `.forecast` | Live temperature, humidity, and forecast | `.weather [city]` | all |
| `.github` | `.gh` | Search GitHub users, stars, and repositories | `.github [username]` | all |
| `.dictionary` | `.define` | Look up word definitions, synonyms, examples | `.dictionary [word]` | all |
| `.anime` | `.mal` | Search MyAnimeList database for series info | `.anime [title]` | all |
| `.manga` | `.mangasrch` | Look up manga chapters, authors, ratings | `.manga [title]` | all |
| `.movie` | `.imdb` | Search movies, plots, release year, ratings | `.movie [title]` | all |
| `.youtube` | `.yts` | Search YouTube videos, views, and channels | `.youtube [query]` | all |
| `.news` | `.headlines` | Get top breaking world headlines | `.news` | all |
| `.character` | `.waifu` | Search anime characters and biographies | `.character [name]` | all |

---

## 🛠️ CATEGORY 10: TOOLS & UTILITIES (`.utilitymenu`)

| Command | Aliases | Description | Usage | Permission |
| :--- | :--- | :--- | :--- | :--- |
| `.utilitymenu` | `.toolsmenu`, `.utilmenu` | Display all utility tools | `.utilitymenu` | all |
| `.calc` | `.math` | High-precision mathematical calculator | `.calc 25*4+10` | all |
| `.qr` | `.qrcode` | Generate downloadable QR Code from text/URL | `.qr [text]` | all |
| `.shorturl` | `.tinyurl` | Shorten long URL links into clean short links | `.shorturl [url]` | all |
| `.time` | `.clock` | Check local and world time in any timezone | `.time [city]` | all |
| `.date` | `.calendar` | Display current Islamic and Gregorian dates | `.date` | all |
| `.tts` | `.speak` | Text to speech audio generator | `.tts [text]` | all |
| `.base64` | `.b64` | Encode or decode strings in Base64 | `.base64 enc/dec [text]` | all |
| `.binary` | `.bin` | Convert text into 0101 binary and vice versa | `.binary [text]` | all |
| `.password` | `.genpass` | Generate strong, secure random password | `.password [len]` | all |
| `.remind` | `.alarm` | Set countdown reminder alert | `.remind 10m [text]` | all |
| `.unitconvert` | `.convert` | Convert metric units (kg, lb, km, miles) | `.unitconvert 100 km to miles` | all |
| `.screenshot` | `.ss` | Take full high-res screenshot of website URL | `.screenshot [url]` | all |
| `.ocr` | `.readtext` | Extract text from replied image via OCR | `.ocr` | all |

---

## 👑 CATEGORY 11: OWNER & DEVELOPER (`.ownermenu`)

| Command | Aliases | Description | Usage | Permission |
| :--- | :--- | :--- | :--- | :--- |
| `.ownermenu` | `.devmenu`, `.mastermenu` | Display all developer & owner controls | `.ownermenu` | owner |
| `.restart` | `.reboot` | Safely reboot bot runtime process | `.restart` | owner |
| `.shutdown` | `.stop` | Gracefully shut down bot engine | `.shutdown` | owner |
| `.public` | `.publicmode`, `.modepublic` | Enable Public Mode globally (everyone can use commands) | `.public` | paired account |
| `.private` | `.privatemode`, `.modeprivate` | Enable Private Mode globally (only paired account can use commands) | `.private` | paired account |
| `.mode` | `.botmode`, `.modes` | Display current access mode or switch between public/private | `.mode [public|private]` | all (view) / paired (switch) |
| `.setprefix` | `.changeprefix` | Update global command prefix | `.setprefix [char]` | owner |
| `.ban` | `.blacklist` | Globally ban user from using KHAN MD | `.ban @user` | owner |
| `.unban` | `.unblacklist` | Remove global ban from user | `.unban @user` | owner |
| `.block` | `.unblock` | Block or unblock user on WhatsApp | `.block @user` | owner |
| `.broadcast` | `.bc` | Broadcast announcement message to groups | `.broadcast [msg]` | owner |
| `.plugins` | `.pluginlist`, `.pluginon`, `.pluginoff` | Manage, enable, or disable bot plugins | `.plugins` | owner |
| `.stats` | `.systemstats` | Detailed developer memory, CPU, and heap stats | `.stats` | owner |
| `.dashboard` | `.web`, `.panel`, `.dash` | View local interactive cyber dashboard address | `.dashboard` | owner |
| `.setbotname` | `.botname` | Change official bot display name | `.setbotname [name]` | owner |
| `.setpp` | `.setbotpp` | Update bot WhatsApp profile picture | `.setpp` | owner |

---

## 🎮 CATEGORY 12: GAMES & ECONOMY (`.gamesmenu`)

| Command | Aliases | Description | Usage | Permission |
| :--- | :--- | :--- | :--- | :--- |
| `.gamesmenu` | `.playmenu`, `.gamemenu` | Display all games & economy commands | `.gamesmenu` | all |
| `.balance` | `.wallet`, `.coins` | Check your coin purse & bank balance | `.balance` | all |
| `.daily` | `.claim` | Claim daily reward coins and experience | `.daily` | all |
| `.work` | `.job` | Work a mini-shift to earn coins | `.work` | all |
| `.level` | `.xp` | View your XP progress and current level | `.level` | all |
| `.rank` | `.tier` | Check your current rank status | `.rank` | all |
| `.leaderboard` | `.top` | Top 10 richest and highest level users | `.leaderboard` | all |
| `.shop` | `.store` | Browse items, badges, and roles in store | `.shop` | all |
| `.inventory` | `.bag` | View your owned items and collection | `.inventory` | all |
| `.slots` | `.slot` | Spin casino slot machine for coin payouts | `.slots [bet]` | all |
| `.guessnumber` | `.guess` | Guess hidden number between 1 and 100 | `.guess [num]` | all |
| `.tictactoe` | `.ttt` | Play classic Tic-Tac-Toe against friend | `.ttt @opponent` | all |
| `.hangman` | `.wordguess` | Classic Hangman word guessing game | `.hangman` | all |
| `.trivia` | `.brain` | Answer trivia questions to win cash prizes | `.trivia` | all |

---

## ⚙️ CATEGORY 13: AUTOMATION (`.automenu`)

| Command | Aliases | Description | Usage | Permission |
| :--- | :--- | :--- | :--- | :--- |
| `.automenu` | `.botautomation` | Display all automated background toggles | `.automenu` | owner |
| `.autoToggles` | `.autoreply`, `.autoread`, `.autoreact`, `.autowelcome`, `.autostatusview`, `.autotyping`, `.autobio` | Toggle autonomous bot behaviors | `.autoread on/off` | owner |
| `.schedule` | `.cron` | Schedule automated reminder or broadcast | `.schedule 1h [msg]` | owner |

---

## 🛠️ CATEGORY 14: ADVANCED SETTINGS (`.settingsmenu`)

| Command | Aliases | Description | Usage | Permission |
| :--- | :--- | :--- | :--- | :--- |
| `.settingsmenu` | `.configmenu` | Display all customizable bot settings | `.settingsmenu` | owner |
| `.mode` | `.switchmode` | Toggle bot mode (public / private) | `.mode public` | owner |
| `.customGreetings` | `.setwelcome`, `.setgoodbye` | Set custom join/leave message templates | `.setwelcome [text]` | admin |
| `.configSetters` | `.setlang`, `.setmenu`, `.settimezone`, `.setbio`, `.setstatus` | Customize UI language, menu style & bio | `.settimezone Asia/Karachi` | owner |

---

## 🛠️ CATEGORY 15: UTILITY & TOOLS (`.utilitymenu`)

| Command | Aliases | Description | Usage | Permission |
| :--- | :--- | :--- | :--- | :--- |
| `.utilitymenu` | `.toolmenu`, `.toolsmenu`, `.utilmenu` | Display all utility and tools commands | `.utilitymenu` | all |
| `.simdata` | `.sim`, `.siminfo`, `.numberinfo` | Supported SIM/network lookup | `.simdata <number>` | all |
| `.jid` | `.channeljid`, `.cjid`, `.findjid` | Extract WhatsApp Channel JID from invitation link | `.jid [channel_link]` | all |
| `.groupid` | `.groups`, `.grouplist`, `.allgroups` | Get all joined WhatsApp group names and JIDs | `.groupid [page]` | owner |

---

## 💻 CATEGORY 16: CYBER & SECURITY TOOLS (`.cybermenu`)

| Command | Aliases | Description | Usage | Permission |
| :--- | :--- | :--- | :--- | :--- |
| `.cybermenu` | `.cyber`, `.cybertools` | Display Cyber & Security tools menu | `.cybermenu` | all |
| `.changedomain` | `.customdomain`, `.domain`, `.cdomain` | Manage custom domains, URL aliases, and Cloudflare Worker routing | `.changedomain <create \| list \| delete \| update \| view \| domains \| setdomain \| help>` | owner |
| `.iptrack` | `.iplink`, `.tracklink`, `.iptracker` | Real consent-based link analytics & WhatsApp visitor report | `.iptrack <URL \| list \| stats <ID> \| delete <ID> \| help>` | owner |

---
**KHAN MD — POWERED BY MOAZZAM**
