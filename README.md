# Rezeptkasten einrichten

Einmal etwa 15 Minuten. Danach öffnet ihr die App nur noch.

Die App braucht eine Webadresse mit https. Dort liegt nur der Programmcode. Die Rezepte liegen in einem privaten Speicher eurer Wahl und als Kopie auf euren Geräten.

## 1. App ins Netz stellen (GitHub Pages, kostenlos)

1. Auf github.com ein neues Repository `rezeptkasten` anlegen, Sichtbarkeit **Public**. Öffentlich ist nur der Programmcode, keine Rezepte und keine Zugangsdaten.
2. „uploading an existing file“ anklicken und den **Inhalt** des Ordners `rezeptkasten` hineinziehen, auch die Unterordner `fonts` und `icons`. Dann „Commit changes“.
3. Settings, Pages, Source „Deploy from a branch“, Branch `main`, Ordner `/ (root)`, „Save“.
4. Nach ein bis zwei Minuten läuft die App unter `https://sndafrei.github.io/rezeptkasten/`.

Ab hier könnt ihr sie schon nutzen, aber noch jeder für sich auf seinem Gerät.

## 2. Privaten Speicher anlegen (GitHub)

1. Ein zweites Repository `rezepte-daten` anlegen, Sichtbarkeit **Private**. Die App verweigert öffentliche Repositorys.
2. Settings, Developer settings, Personal access tokens, Fine-grained tokens, „Generate new token“.
3. Repository access: **Only select repositories**, nur `rezepte-daten`. Permissions: **Contents: Read and write**. Sonst nichts.
4. „Generate token“ und den Schlüssel kopieren. Er wird nur einmal angezeigt.

## 3. Verbinden

1. In der App auf „Einstellungen“: Schlüssel einfügen, Repository prüfen, „Speichern und verbinden“.
2. „Einladungslink kopieren“ und der zweiten Person schicken. Sie öffnet ihn und tippt auf „Speichern und verbinden“. Ein GitHub-Konto braucht sie nicht.

Der Einladungslink enthält den Schlüssel. Wer ihn hat, kann die Rezepte lesen und ändern. Sperren lässt er sich jederzeit auf GitHub, dort wo er erstellt wurde.

## 4. Auf dem Android-Handy

App in Chrome öffnen, Menü, „Zum Startbildschirm hinzufügen“, „Installieren“. Danach steht „Rezepte“ auch im Menü „Teilen“ von TikTok, Galerie und Browser.

TikTok: Ein Link allein reicht nicht, denn TikTok gibt den Rezepttext dazu nicht heraus. Klappe die Beschreibung auf, mach einen Screenshot und teile ihn mit „Rezepte“. Teilst du kurz vorher auch den Link, landet er als Quelle beim selben Rezept.

Unter Windows: In Edge oder Chrome auf das Installieren-Symbol in der Adressleiste klicken.

## 5. Auslesen

Die App sammelt nur. Gelesen wird von Claude:

1. Screenshots mit „Rezepte“ teilen oder in der App hinzufügen und auf „Speichern“ tippen. Das Rezept erscheint sofort als „Wartet auf Claude“, die Bilder sind auf allen Geräten zu sehen.
2. Die geplante Aufgabe „Rezeptkasten Eingang“ im Claude-Konto liest wartende Rezepte aus und trägt Zutaten und Schritte nach. Sie läuft stündlich von 6 bis 23 Uhr und ist unter https://claude.ai/scheduled-task zu finden.
3. Die App zeigt das fertige Rezept beim nächsten Abgleich. Es steht auf „Bitte prüfen“, bis jemand „Passt so“ antippt.

Soll es schneller gehen: in Claude „Rezepte einlesen“ schreiben. Wer ein wartendes Rezept selbst eintippt, nimmt es aus dem Eingang.

Im Speicher erkennt man wartende Rezepte an `"offen": true` in `rezepte/<id>.json`.

### Sofort auslesen (freiwillig)

In den Einstellungen „Mit OpenRouter verbinden“ antippen, ein kostenloses Konto anlegen und bestätigen. Beim Hinzufügen gibt es dann zusätzlich „Sofort auslesen“. Verbundene Geräte bekommen den Zugang beim nächsten Abgleich von selbst.

- Die App nutzt nur Modelle mit der Endung `:free`. Fällt eines aus, springt das nächste ein.
- OpenRouter erlaubt ohne Guthaben etwa 50 Anfragen am Tag.
- Meldet die App, dass eine Freigabe fehlt: auf https://openrouter.ai/settings/privacy die kostenlosen Modelle erlauben, die Eingaben zum Training nutzen können. Also keine privaten Fotos hineingeben.
- Der Schlüssel steht in `einstellungen.json` im privaten Repository. Widerrufen lässt er sich auf https://openrouter.ai/settings/keys.

Ohne gemeinsamen Speicher geht es über die Claude-App: „An Claude schicken“, dort den Block kopieren, zurück und „Antwort einfügen“.

## Alternative: OneDrive statt GitHub

Dafür ist ein Microsoft-Entra-Verzeichnis nötig. In den Einstellungen der App den Speicherort „OneDrive“ wählen.

### Zugriff erlauben

1. entra.microsoft.com öffnen, „App registrations“, „New registration“.
2. Name: `Rezeptkasten`.
3. Supported account types: **Any Entra ID Tenant + Personal Microsoft accounts**.
4. Redirect URI: Plattform **Single-page application (SPA)**, Adresse genau wie in den Einstellungen der App angezeigt, mit `/` am Ende.
5. „Register“ und die **Application (client) ID** kopieren. Sie ist kein Geheimnis. Ein „Client secret“ braucht ihr nicht.

### Verbinden

1. In OneDrive einen Ordner `Rezeptkasten` anlegen, für die andere Person **mit Bearbeitungsrecht** freigeben und den Link kopieren. Benutzt ihr beide dasselbe Microsoft-Konto, entfällt dieser Schritt.
2. In der App auf „Einstellungen“: Anwendungs-ID und Freigabelink eintragen, „Speichern und verbinden“, bei Microsoft anmelden und den Zugriff erlauben.
3. In den Einstellungen „Einladungslink kopieren“ und der anderen Person schicken. Sie öffnet ihn, tippt auf „Speichern und verbinden“ und meldet sich mit ihrem eigenen Microsoft-Konto an.

Microsoft fragt nach Zugriff auf alle Dateien, die du öffnen kannst. Eine engere Erlaubnis gibt es für freigegebene Ordner nicht. Die App liest und schreibt nur im Rezeptordner.

## Gut zu wissen

- Änderungen sind sofort auf dem Gerät und werden abgeglichen, sobald es online ist. Ist die App bei der anderen Person offen, erscheint die Änderung dort in der Regel innerhalb einer Minute.
- Ändert ihr dasselbe Rezept gleichzeitig, gilt die spätere Änderung.
- Mit OneDrive verlangt Microsoft etwa einmal am Tag eine neue Anmeldung, meist nur eine kurze Weiterleitung.
- Jedes Rezept ist eine eigene Datei im Ordner `rezepte`, die Bilder liegen in `bilder`. Versehentlich Gelöschtes findet ihr im Verlauf des Repositorys oder im Papierkorb von OneDrive.
- Neue Version einspielen: Dateien auf GitHub ersetzen. Beim übernächsten Öffnen ist sie aktiv.

Enthaltene freie Schriften: Figtree und Gabarito (SIL OFL 1.1).
