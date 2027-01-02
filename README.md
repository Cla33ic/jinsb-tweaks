# jinsb-tweaks

Six tweaks for [jinsb](https://github.com/34306/jinsb), the tweak app for iOS: one for the dock, one for the Face ID lock icon, one that shows song lyrics on the lock screen, one that turns Spotify's Canvas videos into your wallpaper, one that tints your notifications, and one for the Camera Control button.

| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; | Tweak | What it does |
|---|---|---|
| <img src="docs/dockplus-icon.png" width="48" alt=""> | [DockPlus](#dockplus) | Hides the dock's background, fits up to eight icons, and can hide the Search button and page dots, the App Library, and the names of apps, folders, and widgets |
| <img src="docs/lockicon-icon.png" width="48" alt=""> | [LockIcon](#lockicon) | Moves, resizes, recolors, or hides the Face ID lock icon on the lock screen, or restyles it inside the Dynamic Island; comes with eleven animated designs |
| <img src="docs/locklyrics-icon.png" width="48" alt=""> | [LockLyrics](#locklyrics) | Shows the current song's lyrics line by line on the lock screen, or all of them in full screen |
| <img src="docs/lockcanvas-icon.png" width="48" alt=""> | [LockCanvas](#lockcanvas) | Plays the Canvas video of the current Spotify song as your lock screen wallpaper and, if you like, on your home screen |
| <img src="docs/notitint-icon.png" width="48" alt=""> | [NotiTint](#notitint) | Gives the glass of each notification a slight tint in the main color of its app's icon |
| <img src="docs/camerabutton-icon.png" width="48" alt=""> | [CameraButton](#camerabutton) | Lets you choose what happens when you press Camera Control once or twice |

## Install

You need [jinsb](https://github.com/34306/jinsb) on your iPhone.

1. Copy this address:

   ```
   https://raw.githubusercontent.com/cla33ic/jinsb-tweaks/main/public/repo.json
   ```

2. In jinsb, open **Sources**, tap **+**, paste the address, and tap **Add**.
3. Tap **cla33ic** in the list, then **GET** next to a tweak.

If your tweaks are already running, the new one starts right away. If not, it starts the next time you tap **Inject**. You'll find its switch and settings under **Tweaks**.

To check for updates, pull down in **Sources**. A tweak with a new version shows **UPDATE** instead of a check mark. If the tweak is already running when you update it, the old version keeps running. To switch to the new one, quit jinsb, open it again, and tap **Inject**.

## DockPlus

<img src="docs/dockplus.webp" width="590" alt="Four docks, one above the other: Apple's with its glass background, then three with no background: one with four full-size icons, one with six smaller ones, and one with eight at half size">

Apple's normal dock, then DockPlus with four, six, and eight icons, in the iOS Simulator.

- **Hide the dock background**: the icons sit right on the wallpaper.
- **Fit up to 8 icons**: drag up to eight apps into the dock. With four or fewer, the icons stay full size. Add more, and all the icons in the dock get smaller to fit; take some out, and they grow back. With eight, they're half the usual size. If you turn this off, the dock holds four icons again.
- **Hide Search and page dots**: hides the small bubble above the dock, whether it shows the Search button or the page dots that take its place while you swipe between pages or arrange icons. To search, you can still swipe down on the home screen.
- **Hide the App Library**: swiping stops at your last home screen page, so you can't swipe to the App Library anymore.
- **Hide app names**: hides the names under apps and saved websites (web clips), on the home screen and inside folders. The App Library still shows names.
- **Hide folder names**: hides the names under folders on the home screen. When you open a folder, you still see its name at the top and can change it.
- **Hide widget names**: hides the names under widgets and widget stacks on the home screen. The widgets themselves stay the same.

The last five settings are off by default. None of them moves your icons.

Good to know:

- Icons that no longer fit in the dock move to the first home screen page that has room. If every page is full, they stay in the dock.
- When you turn the tweak off, respring, or restart your iPhone, the icons in spots 5 to 8 move to the home screen, because only four fit without the tweak. They return to the dock once the tweak is running again. But icons that moved because you turned off **Fit up to 8 icons** stay on the home screen until you drag them back.
- **To keep DockPlus working after you quit jinsb, you need jinsb 2.4.0 or later**, with "Stay without jinsb" turned on in jinsb's settings (it's on by default). DockPlus then keeps working until you respring or restart your iPhone. With an older version of jinsb, or with that setting off, DockPlus stops when jinsb is no longer running. Everything it hid comes back, including the dock's background, but the icons stay where they are until you turn the tweak off, respring, or restart your iPhone.
- DockPlus keeps folders in the first four spots, because iOS would break up a folder in spots 5 to 8 when your iPhone restarts. A fifth folder moves to the home screen.
- While you're arranging icons, the ones in the dock get smaller or larger right away. If DockPlus has to move an icon or folder, it waits until you've finished arranging.
- With the App Library hidden, use search to open apps that aren't on your home screen or in the dock. Nothing in the App Library is deleted or changed, and the App Library comes back as soon as you turn the setting off.
- iOS has its own switch for the Search button, in Settings under Home Screen & App Library. If you turn the button off there, iOS shows the page dots all the time instead. iPhones with a home button always show the dots. DockPlus can hide them in both cases.
- With app names hidden, you also won't see the blue dot next to a new app's name, or text like "Waiting…" under an app that's downloading. You'll still see the progress ring on the icon.
- Widgets in Today View, to the left of the first home screen page, keep their names.
- VoiceOver still reads hidden names.
- Atria, which comes with jinsb, also changes the dock's layout and background. Don't use both for the dock.

Tested on an iPhone 16 with iOS 27.2.1. Other iPhones should work but haven't been tested. DockPlus isn't made for iPad or iPhone Duo.

## LockIcon

<img src="docs/lockicon.webp" width="590" alt="Eleven lock icon designs in two groups, each shown locked, with its unlocked look or a moment of its animation below. Top group: a white duck that walks in place, a blue Face ID symbol, Siri as an empty space that becomes a glowing ball, a golden padlock that opens, a Lenny face, and an Apple logo with a shackle that opens. Bottom group: an octopus that stretches upward, a small white Face ID symbol, a fist that raises its middle finger, a larger white Face ID symbol, and the checkra1n logo's two chess pieces, which cross each other. The Lenny face and the Face ID symbols turn into check marks.">

The eleven designs, shown larger than on an iPhone. They were recorded in the iOS Simulator and arranged side by side. In each pair of rows, the top row shows them locked, and the bottom row shows them unlocking or unlocked. Siri shows nothing while locked.

- **Lock icon**: "Lock screen" shows the lock where you want it, in the design, size, and color you choose. On iPhones with a Dynamic Island, the lock moves out of the island and onto the lock screen. "Dynamic Island" keeps the lock in the island, in the design and color you choose, and iOS decides its position and size. On iPhones without a Dynamic Island, it works like "Lock screen." "Apple's default" changes nothing. "Hidden" shows no lock at all.
- **Design**: Apple's lock or one of eleven designs from [LatchKey](https://github.com/MDausch/LatchKey). Each of the eleven plays an animation when your iPhone unlocks and shakes when your face isn't recognized.
- **Color**: the design's original colors, one of nine colors, or your own, entered as a hex code like `#FF9500`. A color you choose covers the whole design, but the duck, the golden padlock, the middle finger, and Siri keep their shading and black lines. On the lock screen, those lines turn light if the color is very dark.
- **Left or right** and **Up or down**: how far to move the lock, in points. 0 is its usual spot or, on iPhones with a Dynamic Island, just below the island. Negative values move the lock left or up.
- **Size (%)**: 100 is the normal size.

Design, color, position, and size only work when **Lock icon** is set to "Lock screen" or "Dynamic Island." Position and size have no effect while the lock is in the island. Face ID and your passcode work as before. When you turn the tweak off, Apple's lock comes back.

**To keep LockIcon working after you quit jinsb, you need jinsb 2.7.0 or later**, with "Stay without jinsb" turned on in jinsb's settings (it's on by default). LockIcon then keeps working until you respring or restart your iPhone. With an older version of jinsb, or with that setting off, LockIcon stops when jinsb is no longer running, and Apple's lock comes back.

Good to know:

- The designs are small pictures, so they look soft when you make them larger.
- With "Original," six of the designs turn light or dark, like Apple's lock. In the Dynamic Island, they're always white. The others keep their own colors.
- In the Dynamic Island, each design is scaled to fit beside the camera, so the size differences between designs aren't the same as on the lock screen.
- A color that's almost black wouldn't show in the Dynamic Island, so the original color is used there instead.
- The Siri design stays invisible until you unlock.
- At the largest size, the big designs can reach the date.
- If an iOS update changes how Apple draws the lock, LockIcon may show Apple's lock instead of the design you chose.

LockIcon needs an iPhone with Face ID. Moving, resizing, recoloring, and hiding the lock, as well as all eleven designs and the "Dynamic Island" option, were tested on an iPhone 16 with iOS 27.2.1. Other iPhones with Face ID should work but haven't been tested.

## LockLyrics

Shows the current song's lyrics on the lock screen, above the music player: the line being sung and, in smaller text, the next one. They stay in sync when you pause, skip, or jump to another part of the song.

**Full-screen lyrics:** while your iPhone is unlocked, quickly tap the very top of the screen three times, on the home screen or in an app. If your iPhone has a Dynamic Island, tap next to it, not on it. The song's full lyrics open, and the line being sung is highlighted and stays in view.

- Tap a line to jump to it in the song.
- Use the buttons at the bottom to pause or to go to the previous or next song.
- Scroll to read ahead. To return to the line being sung, tap the button with its text at the bottom of the screen. While that button is there, the buttons for the previous and next song are hidden.
- To close the lyrics, tap the ✕, tap the top three times again, or swipe up to go home. They also close when your iPhone locks or another app opens.

The lock screen lyrics, **Text alignment**, and **Keep the screen on** were tested on an iPhone 16 with iOS 27.2.1, playing music in Spotify. **Crossfade** and the search for songs with a slightly different length have only been tested on a Mac, not on an iPhone. In a screen recording a user sent from an iPhone 14 Pro with iOS 27.0.1, lyrics also appeared with Apple Music. Other iPhones and music apps, like YouTube Music, may work but haven't been tested. LockLyrics was built for jinsb 2.6.0 and hasn't been tested with older versions.

**Lyrics are off until you turn them on.** In jinsb, open **Tweaks**, tap **LockLyrics**, and turn on **Get lyrics from lrclib.net**. Until you do, nothing is sent, and no lyrics appear on the lock screen or in full screen. Once it's on, LockLyrics sends the title, artist, album, and length of each new song, podcast, or video to [lrclib.net](https://lrclib.net), a free lyrics database. Like any website, lrclib.net also sees your IP address. The lyrics are only kept in memory and never saved.

- **Full-screen lyrics**: "3 taps at the top" or "Off."
- **Text alignment**: "Left" (the default), "Center," or "Right." This applies to both the lock screen and the full-screen lyrics. With "Left," lyrics in right-to-left languages like Arabic and Hebrew stay on the right.
- **Text size**: from 20 to 34. The default is 26. This also changes the size of the full-screen lyrics.
- **Move up**: how far to move the lock screen lyrics up, away from the player, in points.
- **Show later (seconds)**: how long to delay the lyrics if they're ahead of the song. Negative values show them sooner. If lrclib.net only has a version of the song that's up to 5 seconds longer or shorter, LockLyrics uses those lyrics, unless lrclib.net has several such versions with different timing. The timing can still be off; this setting helps if it's off by the same amount all the way through.
- **Crossfade (seconds)**: if crossfade is on in your music app, set the same number here, from 0 to 12. Leave it at 0 if crossfade is off. With crossfade on, Spotify reports songs as shorter than they are: with crossfade set to 10 seconds, it reported a song as 10 seconds too short. Without this setting, LockLyrics may then miss the right lyrics. Whether other apps do the same hasn't been tested, and neither has Spotify's Automix. If more lyrics are out of sync after you change it, set it back to 0.
- **Keep the screen on**: how long the lock screen stays on after you last touch or wake it, while lyrics are showing and music is playing. Choose 30 seconds, 60 seconds, or **While lyrics play**, which keeps it on for up to 10 minutes after that. **Apple's default** changes nothing.

**A longer time also keeps your iPhone unlocked longer.** Once Face ID recognizes you, your iPhone stays unlocked until the screen turns off, and anyone who picks it up before then can get into it. The side button turns the screen off and locks your iPhone right away. A longer time also uses more battery. The setting has no effect in Low Power Mode, or while your iPhone is face down, in a pocket, or too hot. In a test on an iPhone 16 with iOS 27.2.1, it kept the screen on, but not every choice and situation has been tested.

Good to know about full-screen lyrics:

- In many apps, a tap at the top scrolls to the top of the page. The first of your three taps still does that.
- They don't open while you're holding your iPhone sideways, or while Notification Center, Control Center, or the app switcher is open.
- They also need lyrics that are synced to the music.
- They don't keep the screen on. Your iPhone's Auto-Lock setting still applies.
- If LockLyrics itself fails, iOS closes them after about 3 seconds. This has only been tested in the iPhone simulator on a Mac.
- They worked on an iPhone 16 with iOS 27.2.1 and Spotify, though not every situation was tested there. Other iPhones and music apps haven't been tested yet.

You won't see any lyrics on the lock screen:

- when lrclib.net doesn't have the song, or only has lyrics that aren't synced to the music
- when it only has versions of the song with a different length, and their timing differs
- while the large album cover is open
- on the dimmed always-on display
- when there isn't enough room below the clock

If another tweak hides Apple's clock and shows its own, LockLyrics goes by what you can actually see, so the hidden clock doesn't take up room. This only works if the other tweak puts its clock in the same part of the lock screen as Apple's. Otherwise, the lyrics may cover it. It has only been tested on a Mac, with a simple imitation, not a real tweak.

VoiceOver doesn't read the lyrics on the lock screen, and the size of the lyrics doesn't follow the text size you set in iOS.

**Something not working?** Please [open an issue](https://github.com/Cla33ic/jinsb-tweaks/issues) and include the lines from the log in the **jinsb** tab that start with `[JS com.cla33ic.locklyrics]`. They don't contain any song titles or lyrics.

## LockCanvas

<img src="docs/lockcanvas.webp" width="590" alt="Two iPhone screens side by side. Left: the lock screen with the clock and the music player in front of a video of purple dunes at sunset. Right: the home screen with apps and widgets in front of the same video.">

The lock screen and the home screen with LockCanvas, in the iOS Simulator. The video, song, and artist are made up for this picture.

Many songs in Spotify have a Canvas, a short video that loops while the song plays. LockCanvas plays it as your wallpaper, without sound. On the lock screen, it plays behind the clock, your notifications, and the music player. If you turn on the home screen option, it also plays there, behind your apps and widgets. When the next song starts, its video takes over. Your normal wallpaper isn't changed. It comes back as soon as the video is gone.

- **Also show on the home screen**: off by default. When you unlock your iPhone, the video keeps playing. It freezes while you're in an app and starts moving again when you go back to the home screen.
- **Darken video (%)**: from 0 to 60. The default is 40. If the clock or app names are hard to read, darken the video more.

Your normal wallpaper comes back:

- when the music is paused, or you play something in another app
- when a song has no Canvas, or Spotify hasn't saved it on your iPhone
- in Low Power Mode
- when the display dims or turns off, including on the always-on display
- on the lock screen, while the album art is expanded

Good to know:

- LockCanvas only works with Spotify. It can't download videos. It only plays the ones Spotify has already saved on your iPhone. If a song's Canvas doesn't show up, playing the song with Spotify open may help.
- If LockCanvas isn't sure which video belongs to a song, it doesn't show one.
- It depends on how Spotify stores its data. After an update to Spotify or iOS, it may stop showing videos until there's a new version of LockCanvas.
- After you turn it on, or after a respring, it first has to learn how Spotify's data is organized, so the first video can take several seconds to appear.
- Playing videos uses more battery, especially if they also play on the home screen. How much more hasn't been measured.
- App names can be hard to read over some videos, especially if your normal wallpaper is light. Darkening the video more may help.
- To keep LockCanvas working after you quit jinsb, leave "Stay without jinsb" turned on in jinsb's settings (it's on by default). LockCanvas then keeps working until you respring or restart your iPhone. With that setting off, it stops when jinsb is no longer running.
- It works alongside LockLyrics, LockIcon, and DockPlus.

**What it reads:** to find the right video, LockCanvas looks at the Canvas videos Spotify has saved on your iPhone and searches Spotify's database files for the current song. It doesn't use your Spotify account, change Spotify's data, or send anything.

These were tested on an iPhone 16 with iOS 27.2.1 and jinsb 2.6.0: the lock screen, the home screen, unlocking, pausing, changing songs, expanding the album art, Low Power Mode, and turning LockCanvas off. Everything else has only been tested in the iOS Simulator on a Mac. It hasn't been tested on any other iPhone, including iPhone Duo, or on iPad.

LockCanvas isn't made, supported, or approved by Spotify.

**Something not working?** Please [open an issue](https://github.com/Cla33ic/jinsb-tweaks/issues) with the lines from the log that start with `[JS com.cla33ic.lockcanvas]`. You'll find the log in the **jinsb** tab. They don't contain any song titles.

## NotiTint

<img src="docs/notitint.webp" width="590" alt="The same three notifications on two lock screens. Left: all three have the normal glass. Right: the one from Messages is tinted green, the one from Shortcuts purple, and the one from Settings is unchanged.">

The lock screen without NotiTint (left) and with it (right), in the iOS Simulator. Settings has a gray icon, so its notification keeps the normal glass. The notifications are made up for this picture.

Gives the glass of each notification a slight tint in the main color of its app's icon, so you can tell at a glance which app it's from. The glass stays see-through. NotiTint works on the lock screen, in Notification Center, and in banners, for single notifications and for stacks.

- **Strength (%)**: how strong the tint is, from 5 to 40. The default is 20. If notifications are hard to read, choose a lower strength.

Good to know:

- Black icons give a dark tint. White and gray icons, like the one for Settings, give no tint. If a black, white, or gray icon also has a distinct color, that color is used.
- On light glass, the dark tint doesn't get any stronger above 20%, so the text stays easy to read.
- When a message shows a contact's photo, the color still comes from the app's icon.
- NotiTint uses the icon that the notification shows. If you change an app's icon, the tint changes once iOS shows the new icon in notifications. That might not happen until the next respring.
- The first time an app sends a notification, the color fades in, because NotiTint has to wait for the icon. After that, it's there from the start.
- While Increase Contrast is on in iOS Settings, there's no tint.
- Live Activities, the music player, the buttons you see when you swipe a notification, and the larger view you get when you pull down a banner all stay the same.
- When you turn the tweak off, the normal glass comes back right away.
- To keep NotiTint working after you quit jinsb, leave "Stay without jinsb" turned on in jinsb's settings (it's on by default). NotiTint then keeps working until you respring or restart your iPhone. With that setting off, it stops when jinsb is no longer running, and the normal glass comes back.
- It works alongside DockPlus, LockIcon, and LockLyrics.

**What it reads:** which app a notification is from, and the app's icon. It doesn't read the title, the text, or the sender. The colors are only kept in memory, and nothing leaves your iPhone.

NotiTint was tested in the iOS Simulator on a Mac, with jinsb 2.6.0 and 2.7.0. An earlier build without the dark tint was also tried by hand on an iPhone 16 with iOS 27.2.1.

**Something not working?** Please [open an issue](https://github.com/Cla33ic/jinsb-tweaks/issues) and include the lines from the log in the **jinsb** tab that start with `[JS com.cla33ic.notitint]`. They don't contain anything from your notifications.

## CameraButton

Lets you choose what Camera Control does: one action for one press, and another for two. By default, one press opens the camera and two presses turn the flashlight on or off.

CameraButton only works on iPhones with Camera Control. It was built for jinsb 2.6.0 and iOS 27.0.1 to 27.2.1. Camera, Flashlight, Silent mode, Screenshot, Lock, Play/Pause, and Shortcut have been tested on an iPhone 16 with iOS 27.2.1. So far, App has only been tested with a simulated button on a Mac. No other iPhones have been tested yet. If the button misbehaves, turn the tweak off in jinsb under **Tweaks**, or restart your iPhone. A restart puts the button back to normal.

- **One press** and **Two presses**: Camera, Nothing, Flashlight, Silent mode, Screenshot, Lock, Play/Pause, App, or Shortcut.
- **App or shortcut for one press** and **App or shortcut for two presses**: the name of the app as you see it on the home screen, or the exact name of the shortcut. An app's bundle identifier (like `com.apple.mobilesafari`) works too. If your version of jinsb has a list of shortcuts for tweaks like this one, you'll see a list button next to the field while "Shortcut" is chosen, and you can pick your shortcut there instead of typing its name. jinsb 2.6.0 doesn't have the list yet.
- **Wait for a second press (seconds)**: how long the tweak waits for a second press after the first, from 0.2 to 1 second. If you set two presses to "Nothing," it doesn't wait.

CameraButton doesn't change:

- pressing and holding, light presses, and swipes
- the button in the Camera app and in other apps that use it to take pictures
- any press while the screen is off or showing the always-on display, while your iPhone is covered (in a pocket, for example), or while Game Mode is on

Good to know:

- "Camera" opens the app you chose in iOS Settings under Camera Control. With the default settings, it opens about 0.3 seconds later than without the tweak, because the tweak waits for a second press. If you set one press to "Camera" and two presses to "Nothing," iOS opens the camera directly, without waiting.
- CameraButton goes by its own settings, even if iOS is set to open the camera with a double click.
- If Camera Control is turned off in iOS Settings, CameraButton won't work.
- On the lock screen, "App" doesn't work, and iOS decides whether a shortcut can run. All the other actions work there. None of the actions unlock your iPhone.
- Shortcuts run in the background, without opening the Shortcuts app. CameraButton can't tell whether iOS found your shortcut. If nothing happens, check its name or choose it from the list again.
- If CameraButton runs into an error, it hands the button back to iOS until you turn the tweak off and on again.

**Something not working?** Please [open an issue](https://github.com/Cla33ic/jinsb-tweaks/issues) and include the lines from the log in the **jinsb** tab that start with `[JS com.cla33ic.camerabutton]`. They show each press and the chosen action, but not the names of your apps or shortcuts.

## Build

The tweaks are in `source/`. jinsb reads `public/`, which is built from `source/`, so don't edit `public/` by hand. After a change, bump the version in the tweak's `package.json`. Then, with jinsb checked out next to this repo, run this from the `jinsb-tweaks` root:

```
../jinsb/tools/make_source.py source -o public
```

## Credits and license

LockLyrics gets its lyrics from [LRCLIB](https://lrclib.net), a free lyrics database by [tranxuanthang](https://github.com/tranxuanthang/lrclib). This repo contains no lyrics. All lyrics belong to their respective owners.

The eleven LockIcon designs and their animations come from [LatchKey](https://github.com/MDausch/LatchKey) by Maxwell Dausch ([MDausch](https://github.com/MDausch)). The checkra1n design is by ktm0407. LatchKey's readme says it is under the MIT License.

Spotify is a trademark of Spotify AB. This repo contains no Canvas videos.

The [MIT License](LICENSE) in this repo covers only cla33ic's code, not the LatchKey designs. The license notice for the designs is in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
