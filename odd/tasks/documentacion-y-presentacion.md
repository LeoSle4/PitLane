Objetivo: comprobar que documentación y diagramas coinciden con el código actual y actualizar la presentación.
Rama: feat/modelo-datos-nosql (sin git de los agentes; `docs/` está ignorado, respaldo previo en el scratchpad de la sesión).

## Specs
- S1: "verifica que toda la documentaicon, diamagramas, este alineado".
- S2: "ahora prepara el ppt" (actualizar docs/05-exposicion/presentacion-pitlane.pptx con el estado actual; se alinea después de S1).

## Tasks
- [x] T1 (S1) delegado. Auditoría y corrección de documentación y diagramas. Sin commit (los agentes no usan git).
- [x] T2 (S2) delegado. Presentación al día. Sin commit.

## Log
- L1 (2026-11-30) Usuario: "ya esta, ahora prepara el ppt, pero antes de eso verifica que toda la documentaicon, diamagramas, este alineado".
- L2 (2026-11-30) T1 y T2 hechos. S1: guías, READMEs y diagramas de componentes, dependencias, despliegue, físico y lógico alineados con el código; carpetas "anterior" y "propuesta" sin tocar (solo se reportan). S2: la presentación pasa de 18 (no 26) a 20 diapositivas (nuevas 7 y 8), diagramas actuales en 13, 14, 17 y 18, paso 4 de la 19 con push; guía de exposición renumerada. `validate.py`: All validations PASSED. Revisión visual solo con Quick Look (sustituye fuentes); PowerPoint no probado.
- L3 (2026-11-30) Usuario: "listo, crea el script para subir todo a github". Script: .pr/01-cuenta-segura.sh (lo ejecuta el usuario).
