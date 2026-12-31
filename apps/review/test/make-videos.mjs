// Makes test videos whose every frame shows its own number as eight black or white blocks.  node make-videos.mjs <folder>
import { spawnSync } from 'node:child_process'; import fs from 'node:fs';
const dir = process.argv[2], W = 320, H = 180, N = 60; fs.mkdirSync(dir, { recursive: true });
const raw = Buffer.alloc(W * H * N, 90); for (let f = 0; f < N; f++) for (let y = 40; y < 140; y++) for (let x = 0; x < W; x++) raw[f * W * H + y * W + x] = (f + 1) >> (x / 40 | 0) & 1 ? 235 : 20;
const go = (name, fps, ...args) => { const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${W}x${H}`, '-r', fps, '-i', '-', ...args, `${dir}/${name}`], { input: raw }); if (r.status) throw Error(`${name}: ${r.stderr}`); };
const x264 = ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '30', '-bf', '3'];
go('24fps.mp4', '24', ...x264); go('ntsc.mp4', '24000/1001', ...x264); go('60fps.mov', '60', ...x264); go('vp9.webm', '24', '-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', '-pix_fmt', 'yuv420p');
go('uneven.mp4', '24', '-vf', "setpts='(N+floor(N/3))/24/TB'", '-fps_mode', 'passthrough', ...x264);
go('fragmented.mp4', '24', ...x264, '-movflags', '+frag_keyframe+empty_moov');
let r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', `${dir}/24fps.mp4`, '-f', 'lavfi', '-i', 'sine=d=2.8', '-c:v', 'copy', '-c:a', 'aac', `${dir}/sound.mp4`]); if (r.status) throw Error(String(r.stderr));
r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-ss', '0.5', '-i', `${dir}/24fps.mp4`, '-c', 'copy', `${dir}/trimmed.mp4`]); if (r.status) throw Error(String(r.stderr));   // starts mid-GOP, hidden by an edit list
r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', `${dir}/24fps.mp4`, '-c:v', 'prores_ks', `${dir}/prores.mov`]); if (r.status) throw Error(String(r.stderr));
