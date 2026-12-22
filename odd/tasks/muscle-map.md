# Muscle map in the session detail

Objective: a front and back body map in a routine session's detail, with each muscle group colored by how many sets of that session worked it, and the muscles of each exercise guessed from its name and correctable by the user.
Branch: feat/muscle-map, from main at 3e053f4. This is feature 9 of the roadmap; feature 7 (routine groups) is PR #47.

## Specs

- S1. User's idea: "mi idea es implemetar con el historial de la seccion de rutinas, asi como tenemos la grafica con los ejercicios de las rutinas mostrando en forma de grafica implementar en la misma seccion cuando veamos la grafica ver algo como un cuerpo humano marcado por secciones divididas de msculos y que estos esten marcados con color segun el ejercicio que se realizo algo como la imagen que esta guardada en la crpeta de descarga con este nombre: WhatsApp Image 2026-12-22 at 12.29.00 PM.jpeg". The reference image shows a dark screen titled "Visualización", with grey front and back bodies whose worked muscles (chest, shoulders, arms, upper back) are red.
- S2. Answers to the decisions form:
  - mapping: "C. Mixto: diccionario automático + corrección desde la pantalla del cuerpo (recomendado)";
  - period: "Una sesión (al abrir el detalle)";
  - color: "Intensidad según cantidad de series (más series, rojo más fuerte)";
  - secondary muscles: "Contarlos a media intensidad";
  - "Tocar un músculo muestra qué ejercicios y cuántas series lo trabajaron": yes.
- S3. Placement (user): "si eso mismo", confirming the agent's proposal of the session detail screen (History → tap a session), below the exercises table.

## Decisions (agent-owned, proposed to the user)

- D1. Drawing: the path data of react-native-body-highlighter (MIT, "Copyright (c) 2022 ELABBASSI Hicham", https://github.com/HichamELBSI/react-native-body-highlighter) is copied into our own React SVG component: male front and back, left and right paths, with no runtime dependency. Its MIT notice is kept next to the copied data. The colors come from the app's theme; the regions not in D2 (head, hair, hands, feet, ankles, knees, neck) stay neutral.
- D2. Muscle groups: chest, deltoids, biceps, triceps, forearms, abs, obliques, trapezius, upper back (lats included), lower back, glutes, quadriceps, hamstrings, adductors, calves; tibialis optional. Each one maps to the source's slugs.
- D3. Each exercise has primary and secondary muscle groups. A primary group gets 1 per set done and a secondary group gets 0.5. The color scale goes from the neutral body color (0) up to the strongest red at the session's highest value, in a few steps. A legend explains the scale. A text list gives the same information for accessibility.
- D4. Dictionary: a bundled ES/EN keyword dictionary for common gym exercises, matched against the normalized name (lowercase, no accents, words). Unknown exercises are listed as "sin músculos asignados" and color nothing.
- D5. Tapping a muscle lists that session's exercises that work it, with their sets, primary or secondary.
- D6. Corrections (second slice): the user can set an exercise's primary and secondary muscles from the map's panel. They are stored per user in Firestore, keyed by the normalized exercise name, and apply to the whole history. This needs new Firestore rules and their tests (risk item 2), so it gets its own commit, its own PR and a verify.

## Tasks

- [ ] T1 (S1, S2, D1, D2, D3) MuscleMap SVG component (front + back) from the copied paths, with the MIT notice and intensity coloring; unit tests. Route: worker, test-first. Commit:
- [ ] T2 (S2, D2-D5) Domain: muscle groups, ES/EN dictionary, name normalization, session → per-muscle set weight (primary 1, secondary 0.5), muscle → exercises. Route: worker, test-first. Commit:
- [ ] T3 (S2, S3, D3, D5) Session detail integration: the map below the exercises table, legend, tap panel, text list, unassigned exercises, i18n, README, e2e. Route: worker, test-first. Commit:
- [ ] T4 (S2, D6) User corrections: Firestore per-user mapping, rules and rules tests, editor in the tap panel, offline behaviour like other saves. Route: worker, test-first; risk 2, so its own commit, PR and verify. Commit:

## Log

- L1 (2026-12-22): The user's request, verbatim: "tengo una idea que podriamos implementar, pero hablemos de como hacerlo porque no es tan sencillo si no me equivoco, mi idea es implemetar con el historial de la seccion de rutinas, asi como tenemos la grafica con los ejercicios de las rutinas mostrando en forma de grafica implementar en la misma seccion cuando veamos la grafica ver algo como un cuerpo humano marcado por secciones divididas de msculos y que estos esten marcados con color segun el ejercicio que se realizo algo como la imagen que esta guardada en la crpeta de descarga con este nombre: WhatsApp Image 2026-12-22 at 12.29.00 PM.jpeg".
- L2 (2026-12-22): Facts and research.
  - Exercise names are free text (`Exercise.name`, src/routines/domain/routine.ts:31), and there is no exercise catalog.
  - SVG research (gentle-ai-explore) compared four sources:
    - react-native-body-highlighter: MIT, curved paths, slugs listed in D2. Chosen.
    - react-muscle-highlighter: a port of it whose LICENSE has no copyright line.
    - react-body-highlighter: polygon shapes, coarser.
    - Open-Muscle-Map: new, and the origin of its shapes is unclear.
    - Wikimedia's "Muscles_front_and_back.svg" was rejected because it is CC BY-SA.
  - The source has no separate lats (they are in upper-back) and a single deltoid region per view.
