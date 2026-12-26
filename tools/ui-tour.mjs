// Takes the whole guided tour with real keys and mouse, in headless Chrome: node tools/ui-tour.mjs [folder for screenshots]
import assert from "node:assert/strict"; import { studio } from "./browser.mjs";
const { wait, run, key, mouse, say, P, text, shot, go, errors, close } = await studio(9507, process.argv[2]);
const until = async (f, what, ms = 8000) => { for (let t = 0; t < ms; t += 60) { if (await f()) return; await wait(60); } assert.fail("waited for: " + what + " / " + (await say())); }, step = () => run("breaker.tour.step()"), to = (n) => until(async () => (await step()) === n, "step " + (n + 1));
let code = 1;
try {
  await go("tour"); assert.equal(await run("location.search"), ""); assert.match(await text("tour"), /1 of 11 {2}Press play/); const start = await P("JSON.stringify(P)"); await shot("tour-1");
  await wait(400); assert.equal(await step(), 0, "it waits for you"); await key(" "); await to(1);
  await mouse([[2 + 13 + 3.7, 5 + 16 - 8 + 0.5]]); await to(2); await mouse([[140, 8.5]]); await to(3); await shot("tour-knob");
  await key("b"); await key("ArrowDown"); await shot("tour-sounds"); await key("Enter"); await to(4); await key("x"); await wait(300); await shot("tour-mix"); await key("Escape"); await to(5);
  await key("g"); await wait(300); assert.equal(await step(), 5, "opening the room is not enough"); await key("ArrowDown"); await key("Enter"); await to(6); await shot("tour-gen"); await key("u"); await to(7); await key("w"); await to(8);
  await key("Escape"); await key("a"); if (await run("breaker.audio.playing")) await key(" "); await wait(200); await key(" "); await to(9); await shot("tour-song"); await key(" "); await key("Escape"); await key("q"); await key("q"); await key("w"); await wait(300); assert.equal(await step(), 9); await key(" "); await wait(300); await key("m"); await to(10); await key("Escape"); await key("o"); await to(11);
  assert.match(await text("tour"), /Keep them.*Put it back/s); await shot("tour-end"); assert.notEqual(await P("JSON.stringify(P)"), start); await run("document.querySelector('#tour [data-do=back]').click()"); await until(async () => run("document.getElementById('tour').hidden"), "the end"); assert.deepEqual(JSON.parse(await P("JSON.stringify(P)")), JSON.parse(start), "everything is as it was"); assert.equal(await run("breaker.audio.playing"), false);
  await key("u"); assert.notEqual(await P("JSON.stringify(P)"), start, "and that can be undone too"); await key("r");
  await key("F3"); await key("F3"); assert.equal(await step(), 1, "F3 skips"); await run("document.querySelector('#tour [data-do=end]').click()"); assert.equal(await run("document.getElementById('tour').hidden"), true, "nothing changed, nothing to ask"); assert.match(await say(), /F3 starts/);
  assert.deepEqual(errors, []); console.log("the tour works from one end to the other"); code = 0;
} catch (e) { console.error(e); console.error(errors); await shot("tour-failed"); } finally { await close(); }
process.exit(code);
