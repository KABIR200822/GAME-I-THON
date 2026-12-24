<div align="center">

<a href="https://flurrypost-polar-dash.kabir-muni-3583.chatgpt.site/"><img src="assets/polar-dash.svg" width="100%" alt="Polar Dash — animated winter banner. Click to play." /></a>

<img src="https://readme-typing-svg.demolab.com?font=Space+Mono&weight=600&size=20&duration=2800&pause=900&color=469CEB&center=true&vCenter=true&width=650&lines=THE+NORTH+POLE+IS+CALLING;COLLECT.+DODGE.+SURVIVE.;45+SECONDS.+ONE+LIFE." alt="Collect. Dodge. Survive." />

[![PLAY THE GAME](https://img.shields.io/badge/PLAY_THE_GAME-%E2%96%B6-DF2947?style=for-the-badge&labelColor=10254B)](https://flurrypost-polar-dash.kabir-muni-3583.chatgpt.site/)
[![SOURCE](https://img.shields.io/badge/SOURCE-GITHUB-164B87?style=for-the-badge&logo=github)](https://github.com/KABIR200822/GAME-I-THON)

**[Launch Polar Dash in your browser](https://flurrypost-polar-dash.kabir-muni-3583.chatgpt.site/)**

</div>

---

## 01 / Mission briefing

Polar Dash is FlurryPost's Christmas-themed three-lane sled runner. Race through a snowy landscape, collect chocolates, dodge ice walls and hurdles, and survive long enough to unlock the holiday prize wheel.

| RUN TIME | LANES | LIVES | GAME MODES |
|:---:|:---:|:---:|:---:|
| **45 sec** | **3** | **1** | **2** |

## 02 / Game workflow

```mermaid
flowchart TD
    A([Launch Polar Dash]) --> B{Select mode}
    B --> C[Classic run]
    B --> D[Daily challenge]
    C --> E[Start sled run]
    D --> E
    E --> F[Collect chocolate / dodge obstacles]
    F --> G{Collision?}
    G -- Yes --> H[Run ends]
    G -- No --> I{45 seconds survived?}
    I -- No --> F
    I -- Yes --> J[Unlock prize wheel]
    H --> K[Score and leaderboard]
    J --> K
    K --> L{Play again?}
    L -- Yes --> B
    classDef ice fill:#164b87,stroke:#83caff,color:#fff
    classDef red fill:#b92442,stroke:#ff9caa,color:#fff
    classDef green fill:#087a68,stroke:#79e3c8,color:#fff
    class A,B,C,D,E,F,I,K,L ice
    class G,H red
    class J green
```

## 03 / The mechanics

| Mechanic | Behavior |
|---|---|
| Chocolate | +10 points per pickup; increases sled speed |
| Combo | Five consecutive bars unlock double points on subsequent bars until a miss |
| Yellow hurdle | Jump over it or switch lanes |
| Red-X ice wall | Switch lanes; cannot be jumped |
| Collision | Ends the run immediately |
| Victory | Survive 45 seconds to unlock a demo prize spin |

```mermaid
flowchart LR
    A[Collect bar] --> B[Increase speed]
    A --> C[Build streak]
    C --> D{Five in a row?}
    D -- No --> E[10 points per bar]
    D -- Yes --> F[20 points per subsequent bar]
    F --> G[Miss a bar]
    G --> E
```

## 04 / Controls

| Action | Keyboard | Touch |
|---|---|---|
| Move left | Left arrow / A | Swipe left / left button |
| Move right | Right arrow / D | Swipe right / right button |
| Jump | Up arrow / W / Space | Swipe up / jump button |

## 05 / Game modes

| Classic | Daily challenge |
|---|---|
| Chase your personal best | Same daily course for every player |
| Replay anytime | Unlimited attempts |
| Classic leaderboard | Daily leaderboard |
| Victory prize wheel | Course resets at midnight IST |

Prize wheel rewards are demonstration prizes only, with no cash value or redemption.

## 06 / Architecture

<div align="center">

![HTML](https://img.shields.io/badge/HTML5-UI-E34F26?style=flat-square&logo=html5&logoColor=white)
![CSS](https://img.shields.io/badge/CSS3-STYLE-1572B6?style=flat-square&logo=css&logoColor=white)
![JS](https://img.shields.io/badge/JAVASCRIPT-ENGINE-F7DF1E?style=flat-square&logo=javascript&logoColor=black)

</div>

```mermaid
flowchart LR
    A[Keyboard / Touch] --> B[JavaScript game engine]
    B --> C[Movement and collisions]
    B --> D[Score and timer]
    B --> E[Canvas rendering]
    D --> F[Results and personal best]
    F --> G[Web Storage]
    E --> H[HTML / CSS interface]
```

```text
GAME-I-THON/
  assets/
    polar-dash.svg    Animated README artwork
  index.html          Game interface and SVG illustrations
  style.css           Responsive layout and animations
  script.js           Game logic, rendering and scoring
  README.md           Project documentation
```

## 07 / Run locally

No framework, dependencies or build step required.

```bash
git clone https://github.com/KABIR200822/GAME-I-THON.git
cd GAME-I-THON
python3 -m http.server 8000
```

Open [localhost:8000](http://localhost:8000), or open `index.html` directly in a browser.

---

<div align="center">

<img src="https://readme-typing-svg.demolab.com?font=Space+Mono&size=19&duration=2600&pause=1000&color=469CEB&center=true&vCenter=true&width=600&lines=READY+FOR+THE+BLIZZARD%3F;BEAT+YOUR+BEST.+THEN+BEAT+IT+AGAIN." alt="Ready for the blizzard?" />

[![START YOUR RUN](https://img.shields.io/badge/START_YOUR_RUN-DF2947?style=for-the-badge)](https://flurrypost-polar-dash.kabir-muni-3583.chatgpt.site/)

**FLURRYPOST / POLAR DASH**

[Play online](https://flurrypost-polar-dash.kabir-muni-3583.chatgpt.site/) · [GitHub](https://github.com/KABIR200822/GAME-I-THON)

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:10254B,50:1557A2,100:DF2947&height=90&section=footer" width="100%" alt="" />

</div>
