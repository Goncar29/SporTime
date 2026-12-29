# Architecture

How Sportime is put together, from the outside in: the whole system, the inside of a feature, and what happens to a session saved with no connection. Names of folders are those of `src/`.

## The whole system

Each box is a group of features or a service. Everything on the phone works with no connection, except sharing, the export and reading the whole history.

```mermaid
flowchart TB
    user(["Person training"])

    subgraph app["The app"]
        direction TB
        shell["Screens and tabs<br/><i>app</i>"]
        subgraph features["Features"]
            direction LR
            train["Train<br/><i>timer, workouts,<br/>routines, training, plates</i>"]
            progress["Follow your progress<br/><i>history, body</i>"]
            people["Share<br/><i>directory, contacts,<br/>sharing, share</i>"]
            account["Account and help<br/><i>auth, account, settings,<br/>help, feedback</i>"]
        end
    end

    subgraph device["On the device"]
        direction LR
        cues["Sound, voice, vibration<br/>and screen on"]
        local[("Settings, timer in progress<br/>and writes not sent yet")]
        worker["Service worker<br/>opens the app offline"]
    end

    subgraph firebase["Firebase"]
        direction LR
        auth["Google sign-in"]
        rules{{"Security rules"}}
        db[("Firestore")]
        hosting["Hosting<br/>live and test sites"]
    end

    mail["Our mailbox"]

    user --> shell --> features
    train -- "finished sessions" --> progress
    train --> cues
    features --> local
    local -- "when there is a connection" --> rules
    people -- "copies of routines" --> rules
    rules --> db
    account --> auth
    account -. "feedback email" .-> mail
    hosting -. "new versions" .-> worker
    worker --> shell

    classDef green fill:#dcfce7,stroke:#15803d,color:#14532d
    classDef blue fill:#dbeafe,stroke:#1d4ed8,color:#1e3a8a
    classDef amber fill:#fef3c7,stroke:#b45309,color:#78350f
    classDef violet fill:#ede9fe,stroke:#6d28d9,color:#4c1d95
    class shell green
    class train,progress,people,account blue
    class cues,local,worker amber
    class auth,rules,db,hosting violet
```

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
