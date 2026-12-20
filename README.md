# BreezyPDF Lite: HTML to PDF generation as a Service
### Submit a slug of HTML, get a Google Chrome rendered PDF back.
[![Build Status](https://travis-ci.org/danielwestendorf/breezy-pdf-lite.svg?branch=master)](https://travis-ci.org/danielwestendorf/breezy-pdf-lite) [![Open Source Helpers](https://www.codetriage.com/danielwestendorf/breezy-pdf-lite/badges/users.svg)](https://www.codetriage.com/danielwestendorf/breezy-pdf-lite)

[![Deploy](https://www.herokucdn.com/deploy/button.svg)](https://heroku.com/deploy)

A quick to stand up HTML to PDF service powered by headless Google Chrome. Deploy with one click and start generating PDF's from your web application or command line.

### Getting Started

##### 1. Submit HTML to be converted
This is done with a `POST` request the the web server. We'll use some example HTML for this example.
```sh
  curl -X POST -H 'Authorization: Bearer PRIVATE_TOKEN_DEFINED_IN_SERVER_ENVIRONMENT' \
    -H 'Content-Type: text/html' \
    http://url-of-your-breezy-pdf-lite-server/render/html \
    -d "`curl https://raw.githubusercontent.com/danielwestendorf/breezy-pdf-lite/master/sample.html`" \
    -o example.pdf
```

This will create the PDF in the current directory by the name of `example.pdf`.

The server allows four minutes for the entire render, including page loading, completion triggers, and PDF generation. If the deadline expires, the server closes the render's Chrome tab and returns HTTP 504. The `breezy-pdf-timeout` and `breezy-pdf-timer` tags cannot extend this deadline.

##### 2. Configure with `meta` tags (optional)
All configuration for the rendering of your PDF can be configured by meta tags within the HTML you submit. Simply insert the needed meta tag into the head or body of the HTML.

```html
  <meta name="breezy-pdf-width" content="10">
```

| Tag name                    | Default Value      | Description                                                |
| -------------               |:-------------:     | -----                                                      |
| breezy-pdf-filename         | `<uuid>.pdf`       | Name of the PDF. A random UUID is generated if omitted.     |
| breezy-pdf-width            | 8.5                | PDF page width in inches                                   |
| breezy-pdf-height           | 11                 | PDF page height in inches                                  |
| breezy-pdf-cssPageSize      | false              | Use page size defined by CSS                               |
| breezy-pdf-marginTop        | 0.4                | Top margin                                                 |
| breezy-pdf-marginRight      | 0.4                | Right margin                                               |
| breezy-pdf-marginBottom     | 0.4                | Bottom margin                                              |
| breezy-pdf-marginLeft       | 0.4                | Left margin                                                |
| breezy-pdf-landscape        | false              | Print in landscape mode                                    |
| breezy-pdf-scale            | 1                  | Scale the viewport before converting to pdf                |
| breezy-pdf-displayBackground| false              | Render the background in the HTML is included in the PDF   |
| breezy-pdf-remove           |                  | CSS selector for content to remove before rendering        |

View the all the configuration options and their documentation [here](https://docs.breezypdf.com/metadata).

##### 2.a Header and Footer Templates
Configure the HTML template to be included at the top and bottom of every page. Include elements with the classes of date, title, pageNumber, and totalPages to have values inserted at render time. At this time, any images must be DataURI encoded and styles must be specified within the template. Defaults to no HTML.

| CSS class | Description |
| --------- | ----------- |
| date      | Formatted render date displayed in UTC |
| title     | Title of the document specified by the title tag |
| pageNumber| The count of the current page in the PDF |
| totalPages| The total count of pages in the PDF |

##### 2.b Completion Triggers
Notify the rendering engine when your rich content has completed loading and the PDF is ready to be rendered. Most typically used when complex JavaScript needs to be evaluated. The default completion trigger is a timer of 5000ms. If multiple completion triggers, the first trigger used will be adopted based on the order in which they're specified here.

###### Callback
A JavaScript function in the global namespace which will be defined by the renderer. Your code will be invoke this callback when the document is ready for PDF rendering. Optional timeout can be specified in ms, defaulting to 5000ms.

```html
<meta name="breezy-pdf-callback" content="myWorkHereIsDoneCallback">
<meta name="breezy-pdf-timeout" content="3000">
```
```js
function() {
    // My hard working JS here
    window.myWorkHereIsDoneCallback();
}
```

###### Event
A JavaScript event which will be dispatched on an element when the document is ready for PDF rendering. Optional CSS element selector can be specified, defaulting to document. Optional timeout can be specified in ms, defaulting to 5000ms.

```html
<meta name="breezy-pdf-event" content="myCustomEvent">
<meta name="breezy-pdf-element" content="#myContainer">
<meta name="breezy-pdf-timeout" content="3000">
```

```js
var event = new CustomEvent('myCustomEvent');
var element = document.getElementBydId('myContainer');

element.dispatchEvent(event);
```

###### Element
The CSS selector of an element which will be inserted into the document when the document is ready for PDF rendering. Optional timeout can be specified in ms, defaulting to 5000ms.

```html
<meta name="breezy-pdf-element" content="#last-page > #last-element">
<meta name="breezy-pdf-timeout" content="3000">
```

```js
function() {
    // My hard working JS here
    var lastPage    = document.getElementById('#last-page');
    var lastElement = document.createElement('div');
    
    lastElement.id = 'last-element';
    
    lastPage.appendChild(lastElement);
}
```

###### Variable
The variable in the global namespace which will be defined when the document is ready for PDF rendering. Optional timeout can be specified in ms, defaulting to 5000ms.

```html
<meta name="breezy-pdf-variable" content="myWorkHereIsDoneVariable">
```

```js
function() {
    // My hard working JS here
    window.myWorkHereIsDoneVariable = true;
}
```

###### Timer
The predefined amount of time to wait before the document is rendered to PDF. Timer should be specified in ms, defaulting to 5000ms.

```html
<meta name="breezy-pdf-timer" content="10000">
```


### Deployment

#### Heroku
[![Deploy](https://www.herokucdn.com/deploy/button.svg)](https://heroku.com/deploy)

Click the **Deploy to Heroku** button above to create a new app from `app.json`. Heroku generates the private `PRIVATE_TOKEN` automatically; copy it from the app's Config Vars for use in your client. The app listens on Heroku's dynamically assigned `PORT`, so do not set a fixed port.

New deployments use Heroku-24, the Chrome for Testing buildpack, and the Node.js 26.x and Yarn Classic versions declared in `package.json`. For an existing Cedar app, set the stack to `heroku-24`, replace the deprecated Google Chrome buildpack with `heroku-community/chrome-for-testing` before `heroku/nodejs`, and set `CHROME_PATH=chrome` before deploying.

### Clients

- [Ruby/Rack/Rails](https://github.com/danielwestendorf/breezy_pdf_lite-ruby)
- [PHP](https://github.com/jitendra-1217/breezy-pdf-lite-php)
- [Node.js](https://github.com/danielwestendorf/breezy-pdf-lite-client-js)
- [Browserside JS](https://github.com/danielwestendorf/breezy-pdf-lite/issues/5)
- [Java](https://github.com/danielwestendorf/breezy-pdf-lite/issues/6)
- [Swift](https://github.com/danielwestendorf/breezy-pdf-lite/issues/7)
- [Python](https://github.com/danielwestendorf/breezy-pdf-lite/issues/8)
- [Go](https://github.com/danielwestendorf/breezy-pdf-lite/issues/10)

#### Docker

BreezyPDF Lite's Dockerfile pins a Node.js 26 Alpine image by digest and installs the
Chromium package from Alpine. The digest is intentionally immutable; refresh it when
you choose to take a new Node.js, Alpine, or browser patch by running:

```sh
docker buildx imagetools inspect node:26-alpine
docker run --rm node:26-alpine sh -c 'apk update && apk policy chromium'
```

Copy the multi-platform index digest into the `FROM` line and the current Chromium
package version into `CHROMIUM_VERSION`, then rebuild and rerun the checks below from
a clean checkout. The `.dockerignore` keeps dependencies, secrets, test output, and
repository metadata out of the build context.

Run the current checkout with Docker:

```sh
docker build -t breezy-pdf-lite .
docker run --rm -it -p 5002:5002 -e PORT=5002 -e PRIVATE_TOKEN=YOURSUPERSECRETTOKEN breezy-pdf-lite
```

Verify the image before deploying it:

```sh
docker run --rm breezy-pdf-lite node --version
docker run --rm breezy-pdf-lite chromium --version
docker run --rm -d --name breezy-pdf-lite-check -p 5002:5002 \
  -e PORT=5002 -e PRIVATE_TOKEN=YOURSUPERSECRETTOKEN breezy-pdf-lite
ready=false
for attempt in $(seq 1 30); do
  if curl --fail http://localhost:5002/health; then
    ready=true
    break
  fi
  sleep 1
done
if [ "$ready" != true ]; then
  docker logs breezy-pdf-lite-check
  docker rm --force breezy-pdf-lite-check
  exit 1
fi
curl --fail --request POST --header 'Authorization: Bearer YOURSUPERSECRETTOKEN' \
  --header 'Content-Type: text/html' --data '<html><body>healthy</body></html>' \
  http://localhost:5002/render/html --output healthy.pdf
docker rm --force breezy-pdf-lite-check
```

Build from a clean checkout and use a production-only frozen install in the image:

```sh
git clone https://github.com/danielwestendorf/breezy-pdf-lite.git
cd breezy-pdf-lite
docker build --pull --tag breezy-pdf-lite .
```

Use `danielwestendorf/breezy-pdf-lite:latest` as the image name to run the published image.

#### Non-Heroku

1. Install Node.js 26.x LTS, Yarn Classic 1.22.22 (`npm install --global yarn@1.22.22`), and Chrome or Chromium.
2. Run `yarn install --production=true --frozen-lockfile`.
3. Set `PRIVATE_TOKEN` to a secret, for example with `export PRIVATE_TOKEN="$(openssl rand -hex 32)"`.
4. Start the web process with `node index.js`. Set `CHROME_PATH` to the browser executable if it is installed in a location the launcher does not discover.

### Configuration
Standalone and Docker deployments must supply their own `PRIVATE_TOKEN`. The server refuses to start if the token is missing, empty, or contains only whitespace.

| ENV Variable               | Default Value      | Description                                                |
| -------------              |:-------------:     | -----                                                      |
| PRIVATE_TOKEN              | None (required)    | Send `Authorization: Bearer <PRIVATE_TOKEN>` with each request to `POST /render/html`. The `GET /health` endpoint is public. |

Set `DEBUG` Config var to `breezy-pdf-lite:*` to get debugged output.


### Run Tests

Use Node.js 26.x LTS and Yarn Classic 1.22.22. Run `yarn install --frozen-lockfile`
to install development dependencies. Run `yarn test` for the unit suite without
Chrome, `yarn lint` for ESLint, and `yarn coverage` for text and LCOV reports.

`npm run test:browser` runs the browser suite with Google Chrome and Poppler's
`pdftotext` on macOS or Linux. Install Poppler with `brew install poppler` on macOS
or `sudo apt-get install poppler-utils` on Ubuntu. The suite discovers Chrome
automatically or uses the executable specified by `CHROME_PATH`. It starts
Chrome with a temporary profile and a loopback server on ephemeral ports.

On a clean production-only install, run `node test/production-smoke.js` to verify
that the server loads and generates a fallback PDF filename.
