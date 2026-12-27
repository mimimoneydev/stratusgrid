# JetBrains inspection summary

Generated 2026-12-27T17:11:06Z by `scripts/jetbrains/inspect.sh`.

| IDE | Project | Findings | Breakdown |
| --- | --- | --- | --- |
| WebStorm 2026.3 | `apps/web` | **19** | ExceptionCaughtLocallyJS 7, JSFileReferences 3, CssUnresolvedCustomProperty 2, CssOverwrittenProperties 1, CssUnusedSymbol 1, GrazieInspection 1, GrazieStyle 1, HtmlRequiredTitleElement 1, HtmlUnknownAnchorTarget 1, JSDeprecatedSymbols 1 |
| PyCharm 2026.3 | `services/engine` | **198** | PyTypeCheckerInspection 67, PyShadowingNamesInspection 44, PyRedundantParenthesesInspection 19, GrazieStyle 13, GrazieInspection 11, PyUnresolvedReferencesInspection 11, PyUnusedLocalVariableInspection 8, PyListCreationInspection 5, PyShadowingBuiltinsInspection 5, PyUnusedParameterInspection 5, PyMethodMayBeStaticInspection 4, PyBroadExceptionInspection 2, PyProtectedMemberInspection 2, PyChainedComparisonsInspection 1, PyStringFormatInspection 1 |

Raw per-inspection XML reports live in `webstorm/` and `pycharm/`; full details are in `summary.json`.
The numbers include intentional patterns flagged as style warnings (for example re-throwing a caught
`ApiError` or calling the deprecated `execCommand('copy')` as a clipboard fallback).
