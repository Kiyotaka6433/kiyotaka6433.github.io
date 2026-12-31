# kiyotaka6433.github.io

My [portfolio](https://kiyotaka6433.github.io/), and [live versions of my three projects](https://kiyotaka6433.github.io/demos/)
that run in the browser.

[![fetchwise's page with a recorded run of Spring PetClinic](docs/fetchwise.webp)](https://kiyotaka6433.github.io/demos/fetchwise/)

| Page | What you can do there | Project |
|---|---|---|
| [fetchwise](https://kiyotaka6433.github.io/demos/fetchwise/) | Try fixes on a recorded run of Spring PetClinic, or paste a Hibernate SQL log and see which queries repeat | [code](https://github.com/Kiyotaka6433/fetchwise) |
| [VeloCache](https://kiyotaka6433.github.io/demos/velocache/) | Compare a cache that stores everything with one that chooses, on generated traffic or on your own access log | [code](https://github.com/Kiyotaka6433/veloc) |
| [backedby](https://kiyotaka6433.github.io/demos/backedby/) | Read a checked answer, or check your own text against your own source with a small model | [code](https://github.com/Kiyotaka6433/backedby) |

There is no server. Logs and texts you paste are read in your browser and sent nowhere. The backedby page downloads a
model of about 100 MB from Hugging Face, and only after you press the button.

## What is real and what is generated

- **fetchwise:** the report is what fetchwise 0.4.0 returned after each of 40 page views of PetClinic, whose associations
  were set to load lazily. The SQL log comes from the same application without fetchwise.
- **VeloCache:** the traffic is generated. The simulator is a TypeScript version of the Java one, and a test compares both on
  the same requests. The measured figures further down that page come from real Wikimedia traffic against real Redis.
- **backedby:** the example is the output of backedby 0.4.0 with its default model. Your own text is checked by a smaller
  model and a shorter version of the steps, so it finds less. Its accuracy is on the page.

## Run it

```
npm install
npm run dev
```

`npm test` runs the tests, and `npm run build` writes the site to `dist`. TypeScript and Vite; React only for fetchwise's page.

The code is under the [MIT License](LICENSE). The typeface, the model and the libraries have their
[own licences](public/licences.txt).
