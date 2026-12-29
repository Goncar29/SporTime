# Architecture

How Sportime is put together, from the outside in: the whole system, the inside of a feature, and what happens to a session saved with no connection. Names of folders are those of `src/`.

## The whole system

Three layers, one over another. Training and saving work with no connection; signing in, adding contacts, sharing and exporting need one.

```mermaid
flowchart TB
    user(["Person training"])

    subgraph app["The app"]
        direction LR
        train["Train"] ~~~ progress["Follow your<br/>progress"] ~~~ people["Share"] ~~~ account["Account<br/>and help"]
    end

    subgraph device["On the device"]
        direction LR
        cues["Sound, voice<br/>and screen on"] ~~~ local[("Settings and<br/>unsent changes")] ~~~ worker["Service worker:<br/>opens offline"]
    end

    subgraph firebase["Firebase"]
        direction LR
        auth["Google<br/>sign-in"] ~~~ rules{{"Security<br/>rules"}} --> db[("Firestore")] ~~~ hosting["Hosting"]
    end

    user --> app
    app -- "saves here first" --> device
    device -- "sends when there is a connection" --> firebase

    classDef green fill:#dcfce7,stroke:#15803d,color:#14532d
    classDef amber fill:#fef3c7,stroke:#b45309,color:#78350f
    classDef violet fill:#ede9fe,stroke:#6d28d9,color:#4c1d95
    class train,progress,people,account green
    class cues,local,worker amber
    class auth,rules,db,hosting violet
    style app fill:transparent,stroke:#15803d
    style device fill:transparent,stroke:#b45309
    style firebase fill:transparent,stroke:#6d28d9
```

| In the app               | Folders                                               | What it reaches                                                           |
| ------------------------ | ----------------------------------------------------- | ------------------------------------------------------------------------- |
| **Train**                | `timer`, `workouts`, `routines`, `training`, `plates` | Sound, voice, vibration and the screen; finished sessions go to `history` |
| **Follow your progress** | `history`, `body`                                     | Firestore, through the copy on the device                                 |
| **Share**                | `directory`, `contacts`, `sharing`, `share`           | Firestore; copies of routines are sent only with a connection             |
| **Account and help**     | `auth`, `account`, `settings`, `help`, `feedback`     | Google sign-in; feedback opens the person's own email app                 |

The rest holds it together: `app` has the screens and tabs, `shared` the Firebase set-up and the outbox, `i18n` the texts, and `install` and `update` the installation and the new versions that Hosting serves.

## Inside a feature

Arrows say who knows whom. The rules in `domain/` know nobody, so they are tested with no browser and no Firebase, and a service can be replaced without touching them.

```mermaid
flowchart LR
    main["main.tsx<br/>chooses the adapters"]
    ui["ui/<br/>React components and hooks"]
    application["application/<br/>use cases and ports"]
    domain["domain/<br/>pure rules"]
    subgraph infrastructure["infrastructure/ (adapters)"]
        direction TB
        real["Firestore, localStorage,<br/>Web Audio, voice, wake lock"]
        fakes["In-memory fakes<br/>for tests"]
    end

    main --> ui
    main --> infrastructure
    ui --> application
    ui --> domain
    application --> domain
    infrastructure -- "implements the ports" --> application

    classDef green fill:#dcfce7,stroke:#15803d,color:#14532d
    classDef blue fill:#dbeafe,stroke:#1d4ed8,color:#1e3a8a
    classDef amber fill:#fef3c7,stroke:#b45309,color:#78350f
    class domain green
    class ui,application,main blue
    class real,fakes amber
```

## A session saved with no connection

A new save is held twice on the device before it reaches the server, so closing the app at any moment does not lose it.

```mermaid
sequenceDiagram
    actor user as Person
    participant app as App
    participant outbox as Outbox<br/>(localStorage)
    participant cache as Firestore's cache<br/>(on the device)
    participant server as Firestore<br/>(server and rules)

    user->>app: Finishes the training
    app->>outbox: Holds the session
    app-->>user: Shows it in History at once
    outbox->>cache: Hands it over
    cache-->>outbox: Has it: no longer held here
    Note over cache,server: No connection: it waits, even with the app closed
    cache->>server: Sends it when the connection returns
    server->>server: The rules check whose it is and its shape
    server-->>cache: Stored
```

The rules themselves, collection by collection: [firestore-rules.md](firestore-rules.md).
