import { speak } from "../reel.js";
import { readFileSync, writeFileSync } from "node:fs";
const audio = [];
const lengths = [];
for (const text of JSON.parse(readFileSync(0, "utf8"))) {
  const pcm = await speak(text);
  const duration = Math.max(3, Math.ceil(pcm.length / 44100));
  lengths.push(duration);
  audio.push(pcm, Buffer.alloc(duration * 44100 - pcm.length));
}
writeFileSync(process.argv[2], Buffer.concat(audio));
console.log(JSON.stringify(lengths));
