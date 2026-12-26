# Rezeptkasten einrichten

Einmal etwa 15 Minuten. Danach öffnet ihr die App nur noch.

Die App besteht aus diesen Dateien und braucht eine Webadresse mit https. Die Rezepte liegen nicht dort, sondern in eurem OneDrive-Ordner und als Kopie auf euren Geräten.

## 1. App ins Netz stellen (GitHub Pages, kostenlos)

1. Auf github.com ein neues Repository `rezeptkasten` anlegen, Sichtbarkeit **Public**. Öffentlich ist nur der Programmcode, keine Rezepte und keine Zugangsdaten.
2. „uploading an existing file“ anklicken und den **Inhalt** des Ordners `rezeptkasten` hineinziehen, auch die Unterordner `fonts`, `icons` und `ocr`. Dann „Commit changes“.
3. Settings, Pages, Source „Deploy from a branch“, Branch `main`, Ordner `/ (root)`, „Save“.
4. Nach ein bis zwei Minuten läuft die App unter `https://sndafrei.github.io/rezeptkasten/`.

Ab hier könnt ihr sie schon nutzen, aber noch jeder für sich auf seinem Gerät.

## 2. Zugriff auf OneDrive erlauben (Microsoft Entra)

1. entra.microsoft.com öffnen, „App registrations“, „New registration“.
2. Name: `Rezeptkasten`.
3. Supported account types: **Any Entra ID Tenant + Personal Microsoft accounts**.
4. Redirect URI: Plattform **Single-page application (SPA)**, Adresse genau wie in den Einstellungen der App angezeigt, mit `/` am Ende.
5. „Register“ und die **Application (client) ID** kopieren. Sie ist kein Geheimnis. Ein „Client secret“ braucht ihr nicht.

## 3. Verbinden

1. In OneDrive einen Ordner `Rezeptkasten` anlegen, für die andere Person **mit Bearbeitungsrecht** freigeben und den Link kopieren. Benutzt ihr beide dasselbe Microsoft-Konto, entfällt dieser Schritt.
2. In der App auf „Einstellungen“: Anwendungs-ID und Freigabelink eintragen, „Speichern und verbinden“, bei Microsoft anmelden und den Zugriff erlauben.
3. In den Einstellungen „Einladungslink kopieren“ und der anderen Person schicken. Sie öffnet ihn, tippt auf „Speichern und verbinden“ und meldet sich mit ihrem eigenen Microsoft-Konto an.

Microsoft fragt nach Zugriff auf alle Dateien, die du öffnen kannst. Eine engere Erlaubnis gibt es für freigegebene Ordner nicht. Die App liest und schreibt nur im Rezeptordner.

## 4. Auf dem Android-Handy

App in Chrome öffnen, Menü, „Zum Startbildschirm hinzufügen“, „Installieren“. Danach steht „Rezepte“ auch im Menü „Teilen“ von TikTok, Galerie und Browser.

TikTok: Ein Link allein reicht nicht, denn TikTok gibt den Rezepttext dazu nicht heraus. Klappe die Beschreibung auf, mach einen Screenshot und teile ihn mit „Rezepte“. Teilst du kurz vorher auch den Link, landet er als Quelle beim selben Rezept.

Unter Windows: In Edge oder Chrome auf das Installieren-Symbol in der Adressleiste klicken.

## 5. Genauer auslesen (freiwillig)

Ohne weiteres Zutun erkennt das Gerät den Text auf Screenshots selbst. Das ist kostenlos, braucht aber mehr Korrektur, und Brüche wie ½ werden oft falsch gelesen.

Mit einem Claude-Schlüssel liest Claude die Bilder und auch Videos. Schlüssel auf platform.claude.com anlegen, dort Guthaben aufladen und ein monatliches Limit setzen, dann in den Einstellungen eintragen. Abgerechnet wird nach Verbrauch, unabhängig von einem Claude-Abo. Der Schlüssel bleibt auf dem Gerät und steht nicht im Einladungslink.

## Gut zu wissen

- Änderungen sind sofort auf dem Gerät und werden mit OneDrive abgeglichen, sobald es online ist. Ist die App bei der anderen Person offen, erscheint die Änderung dort in der Regel innerhalb einer Minute.
- Ändert ihr dasselbe Rezept gleichzeitig, gilt die spätere Änderung.
- Microsoft verlangt etwa einmal am Tag eine neue Anmeldung. Meist ist das nur eine kurze Weiterleitung ohne Passwort.
- Jedes Rezept ist eine eigene Datei im Ordner `rezepte`, die Bilder liegen in `bilder`. Versehentlich Gelöschtes findet ihr im Papierkorb von OneDrive.
- Neue Version einspielen: Dateien auf GitHub ersetzen. Beim übernächsten Öffnen ist sie aktiv.

Enthaltene freie Software: Tesseract.js und Tesseract (Apache 2.0), Schriften Figtree und Gabarito (SIL OFL 1.1).
