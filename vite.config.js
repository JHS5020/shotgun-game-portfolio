import { defineConfig } from 'vite';

// GitHub Pages(https://<아이디>.github.io/shotgun-game/)에서도 열리도록 상대 경로로 빌드
export default defineConfig({
  base: './',
});
