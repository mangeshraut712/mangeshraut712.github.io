import { isStaticMirrorHost } from '../utils/api-host.js';
import { bindMediaNotes } from './media-notes.js';
import { analytics } from '../services/AnalyticsService.js';
import { isPerformanceAudit } from '../utils/perf-audit.js';
import { escapeHtml as escapeHtmlShared } from '../utils/escape-html.js';

const LASTFM_CDN_ORIGIN = 'https://lastfm.freetls.fastly.net';

function ensureLastFmPreconnect() {
  if (document.querySelector('link[data-lastfm-preconnect]')) {
    return;
  }

  const link = document.createElement('link');
  link.rel = 'preconnect';
  link.href = LASTFM_CDN_ORIGIN;
  link.crossOrigin = 'anonymous';
  link.dataset.lastfmPreconnect = '1';
  document.head.appendChild(link);
}

const LASTFM_JSONP_TIMEOUT_MS = 4500;
const API_DEAD_COOLDOWN_MS = 2 * 60 * 1000;
const API_HOST_DEAD_KEY = 'portfolio_api_host_dead_v1';
const API_HOST_DEAD_UNTIL_KEY = 'portfolio_api_host_dead_until_v1';

export const CURATED_FALLBACK_TRACKS = [
  {
    name: 'Hale Dil',
    cue: 'Listen to how the voice stretches the end of a phrase while the accompaniment keeps moving.',
    milestone: 'Harshit Saxena both composed and sang this song for Murder 2.',
    source: 'T-Series',
    sourceUrl: 'https://www.youtube.com/watch?v=uSibwB2TQC4',
    artist: { '#text': 'Harshit Saxena', name: 'Harshit Saxena' },
    album: { '#text': 'Murder 2 (Original Motion Picture Soundtrack)' },
    resolved_artwork:
      'https://is1-ssl.mzstatic.com/image/thumb/Music114/v4/bb/cc/4b/bbcc4bd9-b705-8cff-d637-6379ac87b9a6/8902894695916_cover.jpg/600x600bb.jpg',
    preview_url:
      'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/c7/96/83/c79683d1-e1d2-325e-7a84-1f066deff33a/mzaf_8339164547711916066.plus.aac.p.m4a',
    apple_music_url: 'https://music.apple.com/us/album/hale-dil/1116333409?i=1116333464',
    spotify_url: 'https://open.spotify.com/search/Hale%20Dil%20Harshit%20Saxena',
    genre: 'Bollywood',
    '@attr': { nowplaying: 'false' },
    image: [
      {
        size: 'small',
        '#text':
          'https://is1-ssl.mzstatic.com/image/thumb/Music114/v4/bb/cc/4b/bbcc4bd9-b705-8cff-d637-6379ac87b9a6/8902894695916_cover.jpg/100x100bb.jpg',
      },
      {
        size: 'large',
        '#text':
          'https://is1-ssl.mzstatic.com/image/thumb/Music114/v4/bb/cc/4b/bbcc4bd9-b705-8cff-d637-6379ac87b9a6/8902894695916_cover.jpg/600x600bb.jpg',
      },
    ],
  },
  {
    name: 'Main Yahaan Hoon',
    cue: 'Follow the melody of the title line. How does it sound different when it comes back after a verse?',
    milestone:
      'The Veer-Zaara soundtrack brought previously unused melodies by Madan Mohan to the screen.',
    source: 'The Indian Express',
    sourceUrl:
      'https://indianexpress.com/article/entertainment/bollywood/javed-akhtar-creative-bankruptcy-bollywoodrefused-to-rewrite-songs-border-2-sandese-aate-hain-10483763/',
    artist: { '#text': 'Madan Mohan', name: 'Madan Mohan' },
    album: { '#text': 'Veer - Zaara' },
    resolved_artwork:
      'https://lastfm-img.freetls.fastly.net/i/u/300x300/9992c1d8b39660dfe273e07e299c72d7.jpg',
    apple_music_url: 'https://music.apple.com/us/search?term=Main%20Yahaan%20Hoon%20Madan%20Mohan',
    spotify_url: 'https://open.spotify.com/search/Main%20Yahaan%20Hoon%20Madan%20Mohan',
    genre: 'Bollywood',
    '@attr': { nowplaying: 'false' },
    image: [
      {
        size: 'large',
        '#text':
          'https://lastfm-img.freetls.fastly.net/i/u/300x300/9992c1d8b39660dfe273e07e299c72d7.jpg',
      },
    ],
  },
  {
    name: 'Aadat',
    cue: 'Try following only the guitar for the first verse. Listen for the moment the whole band takes over.',
    artist: { '#text': 'Jal', name: 'Jal' },
    album: { '#text': 'Kalyug (Original Motion Picture Soundtrack)' },
    resolved_artwork:
      'https://lastfm-img.freetls.fastly.net/i/u/300x300/e5024750356c4513843adbc546f77b25.jpg',
    apple_music_url: 'https://music.apple.com/us/search?term=Aadat%20Jal',
    spotify_url: 'https://open.spotify.com/search/Aadat%20Jal',
    genre: 'Pop / Rock',
    '@attr': { nowplaying: 'false' },
    image: [
      {
        size: 'large',
        '#text':
          'https://lastfm-img.freetls.fastly.net/i/u/300x300/e5024750356c4513843adbc546f77b25.jpg',
      },
    ],
  },
  {
    name: 'Deewaana Deewaana',
    cue: 'Follow the repeated title phrase and count how many voices or instruments answer it.',
    artist: { '#text': 'A.R. Rahman', name: 'A.R. Rahman' },
    album: { '#text': 'Tere Ishk Mein' },
    resolved_artwork:
      'https://lastfm-img.freetls.fastly.net/i/u/300x300/f0ae0a091699c861783983640efc7be3.jpg',
    apple_music_url: 'https://music.apple.com/us/search?term=Deewaana%20Deewaana%20A.R.%20Rahman',
    spotify_url: 'https://open.spotify.com/search/Deewaana%20Deewaana%20A.R.%20Rahman',
    genre: 'Soundtrack',
    '@attr': { nowplaying: 'false' },
    image: [
      {
        size: 'large',
        '#text':
          'https://lastfm-img.freetls.fastly.net/i/u/300x300/f0ae0a091699c861783983640efc7be3.jpg',
      },
    ],
  },
  {
    name: 'Teri Deewani',
    cue: 'Listen for the grain in Kailash Kher’s voice as a quiet phrase rises into the refrain.',
    milestone: 'Sony’s recording credits date this Kailasa track to 2006.',
    source: 'Sony Music',
    sourceUrl: 'https://www.youtube.com/watch?v=zZasH6qkn8M',
    artist: { '#text': 'Kailash Kher', name: 'Kailash Kher' },
    album: { '#text': 'Kailasa' },
    resolved_artwork:
      'https://lastfm-img.freetls.fastly.net/i/u/300x300/a044eba82e974d23af1ddf7493b9a21a.jpg',
    apple_music_url: 'https://music.apple.com/us/search?term=Teri%20Deewani%20Kailash%20Kher',
    spotify_url: 'https://open.spotify.com/search/Teri%20Deewani%20Kailash%20Kher',
    genre: 'Sufi / Folk',
    '@attr': { nowplaying: 'false' },
    image: [
      {
        size: 'large',
        '#text':
          'https://lastfm-img.freetls.fastly.net/i/u/300x300/a044eba82e974d23af1ddf7493b9a21a.jpg',
      },
    ],
  },
  {
    name: 'Aap Ki Kashish',
    cue: 'Tap the pulse under the hook. Notice how the vocal slides across the beat instead of landing squarely on it.',
    artist: { '#text': 'Himesh Reshammiya', name: 'Himesh Reshammiya' },
    album: { '#text': 'Aashiq Banaya Aapne' },
    resolved_artwork:
      'https://lastfm-img.freetls.fastly.net/i/u/300x300/8cf887f7428d3cc0ead7dbeac4d4a5e5.jpg',
    apple_music_url:
      'https://music.apple.com/us/search?term=Aap%20Ki%20Kashish%20Himesh%20Reshammiya',
    spotify_url: 'https://open.spotify.com/search/Aap%20Ki%20Kashish%20Himesh%20Reshammiya',
    genre: 'Bollywood',
    '@attr': { nowplaying: 'false' },
    image: [
      {
        size: 'large',
        '#text':
          'https://lastfm-img.freetls.fastly.net/i/u/300x300/8cf887f7428d3cc0ead7dbeac4d4a5e5.jpg',
      },
    ],
  },
  {
    name: 'Kaho Na Kaho',
    cue: 'Listen for the change in vocal rhythm as the song moves between Hindi and Arabic.',
    artist: { '#text': 'Anu Malik', name: 'Anu Malik' },
    album: { '#text': 'Murder (Original Motion Picture Soundtrack)' },
    resolved_artwork:
      'https://lastfm-img.freetls.fastly.net/i/u/300x300/b893bebee61be01972bba09eeb411676.jpg',
    apple_music_url: 'https://music.apple.com/us/search?term=Kaho%20Na%20Kaho%20Anu%20Malik',
    spotify_url: 'https://open.spotify.com/search/Kaho%20Na%20Kaho%20Anu%20Malik',
    genre: 'Bollywood',
    '@attr': { nowplaying: 'false' },
    image: [
      {
        size: 'large',
        '#text':
          'https://lastfm-img.freetls.fastly.net/i/u/300x300/b893bebee61be01972bba09eeb411676.jpg',
      },
    ],
  },
  {
    name: 'Zara Zara',
    cue: 'Listen to the spaces between Bombay Jayashri’s phrases. Which instrument fills the silence?',
    artist: { '#text': 'Bombay Jayashri', name: 'Bombay Jayashri' },
    album: { '#text': 'Rehnaa Hai Terre Dil Mein' },
    resolved_artwork:
      'https://lastfm-img.freetls.fastly.net/i/u/300x300/355b1426a0ef0629896faf886e03c075.jpg',
    apple_music_url: 'https://music.apple.com/us/search?term=Zara%20Zara%20Bombay%20Jayashri',
    spotify_url: 'https://open.spotify.com/search/Zara%20Zara%20Bombay%20Jayashri',
    genre: 'Bollywood',
    '@attr': { nowplaying: 'false' },
    image: [
      {
        size: 'large',
        '#text':
          'https://lastfm-img.freetls.fastly.net/i/u/300x300/355b1426a0ef0629896faf886e03c075.jpg',
      },
    ],
  },
];

class LastFmService {
  constructor() {
    this.USERNAME = 'mbr63';
    this.PLACEHOLDER_HASH = '2a96cbd8b46e442fc41c2b86b821562f';
    this.UPDATE_INTERVAL_MS = 6000; // 6s fast polling for near-instant scrobble updates
    this.ARTWORK_CACHE_TTL_MS = 10 * 60 * 1000; // 10 min artwork cache
    this.LOCAL_CACHE_KEY = 'assistme:lastfm:recent:v4';
    /** Instant paint only — never keep a day-old shelf as “current”. */
    this.LOCAL_STALE_TTL_MS = 15 * 60 * 1000;
    this.artworkCache = new Map(); // key => { promise, ts }
    this.cachedTracks = null;
    this.cachedListenNow = null;
    this.started = false;
    this.intervalId = null;
    this._currentTrackId = null; // track identity for change detection
    this._shelfSignature = '';
    this._hydratedFromLocal = false;
    this._artworkTokens = new WeakMap();

    const apiBaseUrl = this.resolveMusicApiBase();
    const apiBaseNormalized = apiBaseUrl ? apiBaseUrl.replace(/\/$/, '') : '';
    this.apiUrl = apiBaseNormalized ? `${apiBaseNormalized}/api/music/recent` : '/api/music/recent';
    this.artworkApiUrl = apiBaseNormalized
      ? `${apiBaseNormalized}/api/music/artwork`
      : '/api/music/artwork';
    this.publicApiKey =
      globalThis.APP_CONFIG?.lastfmApiKey ||
      (typeof globalThis.buildConfig !== 'undefined' && globalThis.buildConfig.lastfmApiKey) ||
      '';

    this.hero = null;
    this.currently = null;
    this.audioPlayer = null;
    this.currentPreviewUrl = '';
    this.isAudioPlaying = false;
    this._currentTrackData = null;
  }

  initHero(elements) {
    this.hero = elements;
    if (this.cachedTracks?.[0]) {
      this.updateHero(this.cachedTracks[0]);
    } else {
      this.hydrateFromLocalCache();
      if (this.cachedTracks?.[0]) {
        this.updateHero(this.cachedTracks[0]);
      } else if (CURATED_FALLBACK_TRACKS[0]) {
        this.cachedTracks = CURATED_FALLBACK_TRACKS;
        this.updateHero(CURATED_FALLBACK_TRACKS[0]);
      }
    }

    if (this.hero?.musicCard && !this.hero.musicCard.dataset.clickBound) {
      this.hero.musicCard.dataset.clickBound = '1';
      this.hero.musicCard.style.cursor = 'pointer';
      this.hero.musicCard.addEventListener('click', e => {
        if (
          e.target.closest('#music-spotify-link') ||
          e.target.closest('#music-apple-link') ||
          e.target.closest('#music-preview-btn') ||
          e.target.closest('#music-scrubber-container')
        ) {
          return;
        }
        if (this.hero.spotifyLink?.href) {
          window.open(this.hero.spotifyLink.href, '_blank', 'noopener,noreferrer');
        }
      });
    }

    if (this.hero?.albumArt && !this.hero.albumArt.dataset.bound) {
      this.hero.albumArt.dataset.bound = '1';
      this.hero.albumArt.style.cursor = 'pointer';
      this.hero.albumArt.title = 'Click to toggle 30s audio preview';
      this.hero.albumArt.addEventListener('error', event => {
        const image = event.currentTarget;
        if (image !== this.hero?.albumArt || image.src.startsWith('data:')) return;
        if (this._heroCompactArtwork && image.src === this._heroCompactArtwork) {
          this._failedHeroArtwork = this._heroCompactArtwork;
          this._heroCompactArtwork = '';
          image.src = this._heroOriginalArtwork;
          return;
        }
        image.src = this.getArtworkPlaceholder();
      });
      this.hero.albumArt.addEventListener('click', e => {
        e.stopPropagation();
        this.toggleAudioPreview();
      });
    }

    if (this.hero?.previewBtn && !this.hero.previewBtn.dataset.bound) {
      this.hero.previewBtn.dataset.bound = '1';
      this.hero.previewBtn.addEventListener('click', e => {
        e.stopPropagation();
        this.toggleAudioPreview();
      });
    }

    if (this.hero?.scrubberTrack && !this.hero.scrubberTrack.dataset.bound) {
      this.hero.scrubberTrack.dataset.bound = '1';
      this.hero.scrubberTrack.addEventListener('click', e => {
        e.stopPropagation();
        this.handleScrubberSeek(e);
      });
      this.hero.scrubberTrack.addEventListener('keydown', e => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          e.stopPropagation();
          const step = e.key === 'ArrowRight' ? 2 : -2;
          if (this.audioPlayer) {
            const dur = this.audioPlayer.duration || 30;
            this.audioPlayer.currentTime = Math.max(
              0,
              Math.min(dur, (this.audioPlayer.currentTime || 0) + step)
            );
            this.updateAudioProgress();
          }
        }
      });
    }
  }

  setupAudioPlayer() {
    if (this.audioPlayer || typeof window === 'undefined') return;
    try {
      this.audioPlayer = new Audio();
      this.audioPlayer.preload = 'none';
      this.audioPlayer.crossOrigin = 'anonymous';

      this.audioPlayer.addEventListener('timeupdate', () => {
        this.updateAudioProgress();
      });

      this.audioPlayer.addEventListener('ended', () => {
        this.stopAudioPreview();
      });

      this.audioPlayer.addEventListener('pause', () => {
        if (!this.audioPlayer?.seeking) {
          this.isAudioPlaying = false;
          this.syncAudioPlayerUI();
        }
      });

      this.audioPlayer.addEventListener('playing', () => {
        this.isAudioPlaying = true;
        this.syncAudioPlayerUI();
      });

      this.audioPlayer.addEventListener('error', () => {
        this.stopAudioPreview();
      });
    } catch {
      // Audio not supported in environment
    }
  }

  async toggleAudioPreview() {
    this.setupAudioPlayer();
    if (!this.audioPlayer) return;

    if (this.isAudioPlaying) {
      this.audioPlayer.pause();
      this.isAudioPlaying = false;
      this.syncAudioPlayerUI();
      return;
    }

    if (!this.currentPreviewUrl && this._currentTrackData) {
      const details = await this.fetchAppleMusicDetails(
        this._currentTrackData.name || '',
        this.getArtistName(this._currentTrackData)
      );
      if (details?.previewUrl) {
        this.currentPreviewUrl = details.previewUrl;
        if (details.appleMusicUrl && this.hero?.appleLink) {
          this.hero.appleLink.href = details.appleMusicUrl;
        }
      }
    }

    if (!this.currentPreviewUrl) {
      if (this.hero?.previewTag) {
        this.hero.previewTag.textContent = 'Preview Unavailable';
        setTimeout(() => {
          if (this.hero?.previewTag) {
            this.hero.previewTag.textContent = '30s Preview';
          }
        }, 2200);
      }
      return;
    }

    try {
      if (this.audioPlayer.src !== this.currentPreviewUrl) {
        this.audioPlayer.src = this.currentPreviewUrl;
      }
      await this.audioPlayer.play();
      this.isAudioPlaying = true;
      this.syncAudioPlayerUI();
    } catch {
      this.stopAudioPreview();
    }
  }

  stopAudioPreview() {
    if (this.audioPlayer) {
      this.audioPlayer.pause();
      this.audioPlayer.currentTime = 0;
    }
    this.isAudioPlaying = false;
    this.syncAudioPlayerUI();
    this.updateAudioProgress(0, 30);
  }

  syncAudioPlayerUI() {
    if (!this.hero?.musicCard) return;
    const isNowPlaying = this.hero.musicCard.dataset.musicState === 'playing';
    const shouldSpin = this.isAudioPlaying || isNowPlaying;

    this.hero.musicCard.classList.toggle('is-audio-previewing', this.isAudioPlaying);
    this.hero.musicCard.classList.toggle('is-playing', shouldSpin);

    if (this.hero.previewBtn) {
      this.hero.previewBtn.setAttribute('aria-pressed', String(this.isAudioPlaying));
      this.hero.previewBtn.setAttribute(
        'aria-label',
        this.isAudioPlaying ? 'Pause audio preview' : 'Play 30-second audio preview'
      );
      this.hero.previewBtn.title = this.isAudioPlaying ? 'Pause Preview' : 'Play 30s Audio Preview';
    }
    if (this.hero.previewIcon) {
      this.hero.previewIcon.className = this.isAudioPlaying ? 'fas fa-pause' : 'fas fa-play';
    }
    if (this.hero.playingIndicator) {
      this.hero.playingIndicator.classList.toggle('active', shouldSpin);
    }
    if (this.hero.statusLiveDot) {
      this.hero.statusLiveDot.classList.toggle('active', shouldSpin);
    }
  }

  formatTime(seconds = 0) {
    const s = Math.max(0, Math.floor(seconds));
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  }

  updateAudioProgress(cur = null, dur = null) {
    if (!this.hero?.scrubberFill) return;
    const currentTime = cur !== null ? cur : this.audioPlayer?.currentTime || 0;
    const duration = dur !== null ? dur : this.audioPlayer?.duration || 30;
    const pct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

    this.hero.scrubberFill.style.width = `${pct}%`;
    if (this.hero.scrubberThumb) {
      this.hero.scrubberThumb.style.left = `${pct}%`;
    }
    if (this.hero.scrubberTrack) {
      this.hero.scrubberTrack.setAttribute('aria-valuenow', Math.round(pct));
    }
    if (this.hero.timeCurrent) {
      this.hero.timeCurrent.textContent = this.formatTime(currentTime);
    }
    if (this.hero.timeDuration) {
      this.hero.timeDuration.textContent = this.formatTime(duration);
    }
  }

  handleScrubberSeek(e) {
    if (!this.hero?.scrubberTrack || !this.audioPlayer) return;
    const rect = this.hero.scrubberTrack.getBoundingClientRect();
    const clientX = e.clientX ?? e.touches?.[0]?.clientX ?? 0;
    const offsetX = Math.max(0, Math.min(clientX - rect.left, rect.width));
    const percentage = rect.width > 0 ? offsetX / rect.width : 0;
    const duration = this.audioPlayer.duration || 30;
    this.audioPlayer.currentTime = percentage * duration;
    this.updateAudioProgress();
  }

  updateAmbientGlow(artworkUrl = '') {
    if (!this.hero?.ambientGlow || !artworkUrl || artworkUrl.startsWith('data:')) return;
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 16;
          canvas.height = 16;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) return;
          ctx.drawImage(img, 0, 0, 16, 16);
          const data = ctx.getImageData(0, 0, 16, 16).data;
          let r = 0,
            g = 0,
            b = 0,
            count = 0;
          for (let i = 0; i < data.length; i += 16) {
            const pr = data[i];
            const pg = data[i + 1];
            const pb = data[i + 2];
            const max = Math.max(pr, pg, pb);
            const min = Math.min(pr, pg, pb);
            if (max > 30 && max - min > 15) {
              r += pr;
              g += pg;
              b += pb;
              count += 1;
            }
          }
          if (count > 0) {
            r = Math.round(r / count);
            g = Math.round(g / count);
            b = Math.round(b / count);
            this.hero.ambientGlow.style.setProperty(
              '--music-glow-color',
              `radial-gradient(circle at 40% 50%, rgba(${r}, ${g}, ${b}, 0.5), rgba(${r}, ${g}, ${b}, 0.15) 50%, transparent 75%)`
            );
          }
        } catch {
          // Canvas tainted or unavailable
        }
      };
      img.src = artworkUrl;
    } catch {
      // Image load failed
    }
  }

  initCurrently(elements) {
    this.currently = elements;
    if (this.cachedTracks?.length) {
      this.updateCurrently(this.cachedTracks);
    } else {
      this.hydrateFromLocalCache();
      if (this.cachedTracks?.length) {
        this.updateCurrently(this.cachedTracks);
      } else {
        this.cachedTracks = CURATED_FALLBACK_TRACKS;
        this.updateCurrently(CURATED_FALLBACK_TRACKS);
      }
    }
  }

  resolveMusicApiBase() {
    if (typeof window === 'undefined') {
      return globalThis.APP_CONFIG?.apiBaseUrl || globalThis.buildConfig?.apiBaseUrl || '';
    }

    const host = window.location.hostname;
    const loopback = ['localhost', '127.0.0.1', '0.0.0.0', '[::1]'].includes(host);
    if (loopback) {
      return window.location.origin;
    }

    // Prefer CHAT_API_BASE / APP_CONFIG (Cloudflare Worker) over blocked Vercel
    const EDGE = 'https://assistme-chat.mangeshraut712.workers.dev';
    const configured =
      globalThis.APP_CONFIG?.apiBaseUrl || globalThis.buildConfig?.apiBaseUrl || '';
    if (configured && !/mangeshraut\.pro|vercel\.app/i.test(configured)) {
      return configured.replace(/\/$/, '');
    }

    if (isStaticMirrorHost(host)) {
      // Edge worker hosts /api/music/recent — never hit blocked Vercel
      if (configured && !/mangeshraut\.pro|vercel\.app/i.test(configured)) {
        return configured.replace(/\/$/, '');
      }
      return EDGE;
    }

    return configured || window.location.origin;
  }

  isLoopbackHost() {
    if (typeof window === 'undefined') {
      return false;
    }

    return ['localhost', '127.0.0.1', '0.0.0.0', '[::1]'].includes(window.location.hostname);
  }

  escapeHtml(value = '') {
    return escapeHtmlShared(value);
  }

  getArtistName(track) {
    return track?.artist?.['#text'] || track?.artist?.name || 'Unknown Artist';
  }

  buildSpotifySearchUrl(trackName = '', artistName = '') {
    const query = `${trackName} ${artistName}`.trim();
    return query
      ? `https://open.spotify.com/search/${encodeURIComponent(query)}`
      : 'https://open.spotify.com';
  }

  buildLastFmProfileUrl(user = this.USERNAME) {
    return `https://www.last.fm/user/${encodeURIComponent(user || 'mbr63')}`;
  }

  formatRelativeListenTime(uts, nowMs = Date.now()) {
    if (uts == null || uts === '') return '';
    const seconds = Math.max(0, Math.floor(nowMs / 1000 - Number(uts)));
    if (!Number.isFinite(seconds)) return '';
    if (seconds < 45) return 'Just now';
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
    if (seconds < 86400 * 7) return `${Math.floor(seconds / 86400)}d ago`;
    try {
      return new Date(Number(uts) * 1000).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
      });
    } catch {
      return '';
    }
  }

  buildWeekBins(tracks = [], nowMs = Date.now()) {
    const startToday = new Date(nowMs);
    startToday.setUTCHours(0, 0, 0, 0);
    const bins = [];
    for (let i = 6; i >= 0; i -= 1) {
      const dayStart = new Date(startToday.getTime() - i * 86400000);
      bins.push({
        day: dayStart
          .toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })
          .slice(0, 2),
        count: 0,
        start: Math.floor(dayStart.getTime() / 1000),
      });
    }
    for (const track of tracks) {
      const uts = Number(track?.date?.uts);
      if (!Number.isFinite(uts)) continue;
      for (const bucket of bins) {
        if (uts >= bucket.start && uts < bucket.start + 86400) {
          bucket.count += 1;
          break;
        }
      }
    }
    return bins.map(({ day, count }) => ({ day, count }));
  }

  deriveTopArtistsFromTracks(tracks = [], limit = 5) {
    const counts = new Map();
    for (const track of tracks) {
      const name = this.getArtistName(track);
      if (!name || name === 'Unknown Artist') continue;
      counts.set(name, (counts.get(name) || 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, limit)
      .map(([name, playcount]) => ({
        name,
        playcount: String(playcount),
        url: `https://www.last.fm/music/${encodeURIComponent(name)}`,
      }));
  }

  normalizeListenNow(payload, tracks = []) {
    const meta =
      payload?.listen_now && typeof payload.listen_now === 'object' ? payload.listen_now : {};
    const topArtists = Array.isArray(meta.top_artists)
      ? meta.top_artists.filter(artist => artist?.name).slice(0, 5)
      : [];
    const weekBins =
      Array.isArray(meta.week_bins) && meta.week_bins.length
        ? meta.week_bins.map(bin => ({
            day: String(bin?.day || '').slice(0, 2) || '·',
            count: Math.max(0, Number(bin?.count) || 0),
          }))
        : this.buildWeekBins(tracks);
    return {
      profile_url: meta.profile_url || this.buildLastFmProfileUrl(),
      top_artists: topArtists.length ? topArtists : this.deriveTopArtistsFromTracks(tracks),
      week_bins: weekBins,
    };
  }

  getArtworkPlaceholder() {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
      <circle cx="32" cy="32" r="32" fill="#1d1d1f"/>
      <circle cx="32" cy="32" r="25" stroke="#626268" fill="none"/>
      <path fill="#fff" d="M27 22v16a6 5 0 1 0 3 4V28l11-3v10a6 5 0 1 0 3 4V18z"/>
    </svg>`;
    return `data:image/svg+xml;base64,${btoa(svg)}`;
  }

  normalizeArtworkUrl(url = '', preferredSize = '1000x1000') {
    if (!url) return '';
    return url
      .replace('/34s/', `/${preferredSize}/`)
      .replace('/64s/', `/${preferredSize}/`)
      .replace('/174s/', `/${preferredSize}/`)
      .replace('/300x300/', `/${preferredSize}/`)
      .replace('/600x600/', `/${preferredSize}/`);
  }

  getHeroArtworkUrl(url = '') {
    try {
      const parsed = new URL(url);
      const isLastFmCdn = ['lastfm-img.freetls.fastly.net', 'lastfm.freetls.fastly.net'].includes(
        parsed.hostname
      );
      if (!isLastFmCdn || !/^\/i\/u\/(?:600x600|1000x1000)\//.test(parsed.pathname)) {
        return url;
      }
      // The compact disc is about 60 CSS pixels; 300px covers high-density displays.
      parsed.pathname = parsed.pathname.replace(
        /^\/i\/u\/(?:600x600|1000x1000)\//,
        '/i/u/300x300/'
      );
      return parsed.href;
    } catch {
      return url;
    }
  }

  isUsableArtwork(url = '') {
    return Boolean(url) && !url.includes(this.PLACEHOLDER_HASH);
  }

  getBestImage(track, preferredSizes = ['extralarge', 'large', 'medium', 'small']) {
    const resolved = this.normalizeArtworkUrl(track?.resolved_artwork || '', '1000x1000');
    if (this.isUsableArtwork(resolved) && this.isSafeHttpsUrl(resolved)) {
      return resolved;
    }

    if (!Array.isArray(track?.image)) {
      return this.getArtworkPlaceholder();
    }

    // Build index map for O(1) lookups
    const imageMap = new Map(track.image.map(img => [img.size, img]));

    for (const size of preferredSizes) {
      const image = imageMap.get(size);
      const normalized = this.normalizeArtworkUrl(image?.['#text'] || '', '1000x1000');
      if (this.isUsableArtwork(normalized)) {
        return normalized;
      }
    }

    for (let i = track.image.length - 1; i >= 0; i -= 1) {
      const normalized = this.normalizeArtworkUrl(track.image[i]?.['#text'] || '', '1000x1000');
      if (this.isUsableArtwork(normalized)) {
        return normalized;
      }
    }

    return this.getArtworkPlaceholder();
  }

  needsArtworkHydration(url = '') {
    return !this.isUsableArtwork(url) || url.startsWith('data:') || !this.isSafeHttpsUrl(url);
  }

  pickItunesDetails(results = [], trackName = '', artistName = '') {
    if (!Array.isArray(results) || !results.length) return null;

    const norm = value =>
      String(value || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
    const wantTrack = norm(trackName);
    const wantArtist = norm(artistName);

    let bestItem = null;
    let bestScore = -1;
    for (const item of results) {
      const gotTrack = norm(item?.trackName);
      const gotArtist = norm(item?.artistName);

      // Strict artist integrity: never cross-match distinct artists
      if (wantArtist && gotArtist) {
        if (wantArtist.includes('nusrat') && !gotArtist.includes('nusrat')) continue;
        if (wantArtist.includes('rahat') && !gotArtist.includes('rahat')) continue;
      }

      let score = 0;
      if (wantTrack && gotTrack === wantTrack) score += 5;
      else if (wantTrack && gotTrack.includes(wantTrack)) score += 3;
      else if (wantTrack && wantTrack.includes(gotTrack) && gotTrack.length > 3) score += 2;
      if (wantArtist && gotArtist === wantArtist) score += 5;
      else if (wantArtist && gotArtist.includes(wantArtist)) score += 3;
      else if (wantArtist && wantArtist.includes(gotArtist) && gotArtist.length > 2) score += 2;
      if (score > bestScore && item?.artworkUrl100) {
        bestScore = score;
        bestItem = item;
      }
    }

    if (!bestItem && results[0]?.artworkUrl100 && bestScore < 0) {
      if (!wantTrack && !wantArtist) bestItem = results[0];
    }

    if (!bestItem) return null;

    const artwork = bestItem.artworkUrl100
      ? String(bestItem.artworkUrl100).replace('100x100bb', '1000x1000bb')
      : null;

    return {
      artwork,
      previewUrl: bestItem.previewUrl || '',
      appleMusicUrl: bestItem.trackViewUrl || '',
      genre: bestItem.primaryGenreName || '',
      durationMs: bestItem.trackTimeMillis || 0,
      trackName: bestItem.trackName || trackName,
      artistName: bestItem.artistName || artistName,
    };
  }

  pickItunesArtwork(results = [], trackName = '', artistName = '') {
    const details = this.pickItunesDetails(results, trackName, artistName);
    return details?.artwork || null;
  }

  fetchAppleMusicDetailsViaJsonp(trackName = '', artistName = '', country = '') {
    if (typeof globalThis.document === 'undefined') return Promise.resolve(null);
    return new Promise(resolve => {
      const query = encodeURIComponent(`${trackName} ${artistName}`.trim());
      const countryParam = country ? `&country=${encodeURIComponent(country)}` : '';
      const callbackName = `__itunesCb_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const script = globalThis.document.createElement('script');
      let settled = false;

      const cleanup = () => {
        if (!settled) settled = true;
        clearTimeout(timer);
        try {
          delete globalThis[callbackName];
        } catch {
          // Ignore deletion error
        }
        if (script.parentNode) script.parentNode.removeChild(script);
      };

      const timer = globalThis.setTimeout(() => {
        cleanup();
        resolve(null);
      }, 4500);

      globalThis[callbackName] = data => {
        cleanup();
        const details = this.pickItunesDetails(data?.results || [], trackName, artistName);
        resolve(details || null);
      };

      script.src = `https://itunes.apple.com/search?term=${query}&entity=song&limit=5${countryParam}&callback=${callbackName}`;
      script.async = true;
      script.onerror = () => {
        cleanup();
        resolve(null);
      };
      globalThis.document.head.appendChild(script);
    });
  }

  fetchAppleMusicArtworkViaJsonp(trackName = '', artistName = '') {
    return this.fetchAppleMusicDetailsViaJsonp(trackName, artistName).then(
      details => details?.artwork || null
    );
  }

  async fetchAppleMusicDetails(trackName = '', artistName = '') {
    if (isPerformanceAudit()) {
      return null;
    }

    const cacheKey = `details::${trackName}::${artistName}`.trim().toLowerCase();
    if (!cacheKey) return null;

    const cached = this.artworkCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < this.ARTWORK_CACHE_TTL_MS) {
      return cached.promise;
    }

    const pending = (async () => {
      // 1. Prioritize serverless backend API proxy (multi-storefront iTunes, verified mappings, rich caching)
      try {
        const response = await fetch(
          `${this.artworkApiUrl}?${new URLSearchParams({
            track: trackName,
            artist: artistName,
          })}`,
          {
            headers: { Accept: 'application/json' },
            signal: AbortSignal.timeout?.(4000),
          }
        );
        if (response.ok) {
          const data = await response.json();
          if (data?.artwork_url && this.isSafeHttpsUrl(data.artwork_url)) {
            return {
              artwork: data.artwork_url,
              previewUrl: data.preview_url || '',
              appleMusicUrl: data.apple_music_url || '',
              genre: data.genre || '',
            };
          }
        }
      } catch {
        // Backend API offline or timed out
      }

      // 2. Direct client-side iTunes Search via JSONP (default storefront)
      try {
        const jsonpDetails = await this.fetchAppleMusicDetailsViaJsonp(trackName, artistName);
        if (jsonpDetails) {
          return jsonpDetails;
        }
      } catch {
        // iTunes API unavailable
      }

      // 3. Direct client-side iTunes Search via JSONP with IN storefront fallback
      try {
        const jsonpDetailsIn = await this.fetchAppleMusicDetailsViaJsonp(
          trackName,
          artistName,
          'IN'
        );
        if (jsonpDetailsIn) {
          return jsonpDetailsIn;
        }
      } catch {
        // iTunes IN fallback unavailable
      }

      return null;
    })();

    this.artworkCache.set(cacheKey, { promise: pending, ts: Date.now() });
    return pending;
  }

  async fetchAppleMusicArtwork(trackName = '', artistName = '') {
    const details = await this.fetchAppleMusicDetails(trackName, artistName);
    return details?.artwork || null;
  }

  hydrateFallbackArtwork(imageNode, track, { fallbackUrl = '', trackId = '' } = {}) {
    if (!imageNode || !track) return;

    const resolvedId = trackId || `${track.name || ''}::${this.getArtistName(track)}`;
    const token = (this._artworkTokens.get(imageNode) || 0) + 1;
    this._artworkTokens.set(imageNode, token);

    // Always prefer authentic scrobbled Last.fm / Spotify album artwork! Paint immediately and return.
    if (
      this.isUsableArtwork(fallbackUrl) &&
      this.isSafeHttpsUrl(fallbackUrl) &&
      !fallbackUrl.startsWith('data:')
    ) {
      if (imageNode.src !== fallbackUrl) {
        imageNode.src = fallbackUrl;
      }
      return;
    }

    // Only query external search fallback when Last.fm has NO usable scrobbled artwork
    this.fetchAppleMusicArtwork(track.name || '', this.getArtistName(track)).then(artworkUrl => {
      if (this._artworkTokens.get(imageNode) !== token) {
        return;
      }
      if (imageNode.dataset.trackId && imageNode.dataset.trackId !== resolvedId) {
        return;
      }
      const nextUrl = artworkUrl || fallbackUrl;
      if (nextUrl && this.isSafeHttpsUrl(nextUrl) && imageNode.src !== nextUrl) {
        imageNode.src = nextUrl;
      }
    });
  }

  setCardVisibility(element, visible) {
    if (!element) return;
    element.hidden = !visible;
    element.style.display = visible ? '' : 'none';
  }

  hydrateFromLocalCache() {
    if (this._hydratedFromLocal) {
      return Boolean(this.cachedTracks?.length);
    }
    this._hydratedFromLocal = true;

    try {
      // Prefer v4; migrate readable older caches once if still fresh enough.
      let raw = globalThis.localStorage?.getItem(this.LOCAL_CACHE_KEY);
      if (!raw) {
        raw = globalThis.localStorage?.getItem('assistme:lastfm:recent:v3');
      }
      if (!raw) {
        raw = globalThis.localStorage?.getItem('assistme:lastfm:recent:v2');
      }
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      const tracks = Array.isArray(parsed?.tracks) ? parsed.tracks : null;
      const age = Date.now() - Number(parsed?.ts || 0);
      if (!tracks?.length || age > this.LOCAL_STALE_TTL_MS) {
        return false;
      }

      // Older releases could persist the curated shelf as listening history.
      if (JSON.stringify(tracks) === JSON.stringify(CURATED_FALLBACK_TRACKS)) return false;
      for (const track of tracks) {
        if (track?.['@attr']) delete track['@attr'].nowplaying;
      }
      this.cachedTracks = tracks;
      this.cachedListenNow = this.normalizeListenNow(parsed, tracks);
      this.updateHero(tracks[0]);
      this.updateCurrently(tracks);
      this.updateListenNowMini(this.cachedListenNow);
      return true;
    } catch {
      return false;
    }
  }

  persistLocalCache(tracks, listenNow = null) {
    try {
      globalThis.localStorage?.setItem(
        this.LOCAL_CACHE_KEY,
        JSON.stringify({
          ts: Date.now(),
          tracks,
          listen_now: listenNow || this.cachedListenNow || null,
        })
      );
    } catch {
      // ignore localStorage failures
    }
  }

  getTracksFromPayload(payload) {
    const raw =
      payload?.recenttracks?.track || (Array.isArray(payload?.tracks) ? payload.tracks : null);
    if (Array.isArray(raw)) return raw;
    if (raw && typeof raw === 'object') return [raw];
    return [];
  }

  isApiHostCoolingDown() {
    try {
      const until = Number(sessionStorage.getItem(API_HOST_DEAD_UNTIL_KEY) || 0);
      if (until && Date.now() < until) {
        return true;
      }
      if (until && Date.now() >= until) {
        sessionStorage.removeItem(API_HOST_DEAD_UNTIL_KEY);
        sessionStorage.removeItem(API_HOST_DEAD_KEY);
      }
      return sessionStorage.getItem(API_HOST_DEAD_KEY) === '1' && !until;
    } catch {
      return false;
    }
  }

  markApiHostTransientFailure(status = 0) {
    try {
      // Only hard-skip on fair-use / payment blocks. Timeouts & 5xx get a short cooldown.
      if (status === 402) {
        sessionStorage.setItem(API_HOST_DEAD_KEY, '1');
        sessionStorage.setItem(API_HOST_DEAD_UNTIL_KEY, String(Date.now() + 30 * 60 * 1000));
        return;
      }
      sessionStorage.setItem(API_HOST_DEAD_UNTIL_KEY, String(Date.now() + API_DEAD_COOLDOWN_MS));
    } catch {
      // ignore
    }
  }

  clearApiHostFailure() {
    try {
      sessionStorage.removeItem(API_HOST_DEAD_KEY);
      sessionStorage.removeItem(API_HOST_DEAD_UNTIL_KEY);
    } catch {
      // ignore
    }
  }

  distinctSongs(tracks) {
    const seen = new Set();
    return tracks.filter(track => {
      const key = JSON.stringify([
        track.name?.trim(),
        this.getArtistName(track).trim(),
      ]).toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  mergePartialHistory(tracks) {
    const now = Date.now() / 1000;
    const playing = tracks.find(track => track?.['@attr']?.nowplaying === 'true');
    const completed = [...tracks, ...(this.cachedTracks || [])]
      .filter(track => {
        const age = now - Number(track?.date?.uts);
        return (
          !this.isMusicPick(track) &&
          track?.['@attr']?.nowplaying !== 'true' &&
          age >= 0 &&
          age < 14 * 86400
        );
      })
      .sort((a, b) => b.date.uts - a.date.uts);
    if (!completed.length) return tracks;
    return this.distinctSongs(playing ? [playing, ...completed] : completed).slice(0, 20);
  }

  applyRecentPayload(payload, source) {
    const curated = payload?.mode === 'offline-curated' || source === 'curated-fallback';
    let tracks = this.getTracksFromPayload(payload);
    if (!tracks.length) {
      return false;
    }

    // A latest-song response is a partial update, not a replacement for the shelf.
    const partial = ['latest-song', 'latest-with-history', 'cached-history'].includes(
      payload.source
    );
    if (!curated && partial) tracks = this.mergePartialHistory(tracks);
    const listenNow = this.normalizeListenNow(payload, partial ? [] : tracks);
    const signature = JSON.stringify(tracks);
    const unchanged = signature === this._shelfSignature;
    this.cachedTracks = tracks;
    this.cachedListenNow = listenNow;
    this.curatedTracks = curated ? tracks : null;
    if (!curated) this.persistLocalCache(tracks, listenNow);
    this.clearApiHostFailure();

    this._shelfSignature = signature;
    this.updateHero(tracks[0]);
    if (!unchanged) this.updateCurrently(tracks);
    this.updateListenNowMini(listenNow);

    analytics?.track?.('music_loaded', {
      source,
      track_count: tracks.length,
      has_now_playing: tracks.some(track => track?.['@attr']?.nowplaying === 'true'),
      unchanged: Boolean(unchanged),
      top_artists: listenNow.top_artists?.length || 0,
    });
    return true;
  }

  async fetchRecentFromProxy(limit = 10) {
    const edgeUrl = `https://assistme-chat.mangeshraut712.workers.dev/api/music/recent?user=${encodeURIComponent(this.USERNAME)}&limit=${encodeURIComponent(limit)}&_=${Date.now()}`;
    const isEdgeWorker = this.apiUrl.includes('workers.dev');
    const controller = new AbortController();
    const timeoutId = globalThis.setTimeout(() => controller.abort(), 3500);

    try {
      const bust = Date.now();
      let response = await fetch(
        `${this.apiUrl}?user=${encodeURIComponent(this.USERNAME)}&limit=${encodeURIComponent(limit)}&_=${bust}`,
        {
          signal: controller.signal,
          cache: 'no-store',
          headers: {
            Accept: 'application/json',
          },
        }
      ).catch(() => null);

      let payload = null;
      if (response && response.ok) {
        try {
          payload = await response.json();
        } catch {
          payload = null;
        }
      }

      let tracks = this.getTracksFromPayload(payload);

      // If primary endpoint failed OR returned an empty tracks list (e.g. offline dev server or unconfigured proxy),
      // seamlessly query the production Cloudflare Edge Worker with a dedicated abort signal!
      if (!tracks.length && !isEdgeWorker) {
        try {
          const edgeController = new AbortController();
          const edgeTimeoutId = globalThis.setTimeout(() => edgeController.abort(), 4000);
          try {
            const edgeRes = await fetch(edgeUrl, {
              signal: edgeController.signal,
              cache: 'no-store',
              headers: {
                Accept: 'application/json',
              },
            });
            if (edgeRes && edgeRes.ok) {
              const edgePayload = await edgeRes.json();
              const edgeTracks = this.getTracksFromPayload(edgePayload);
              if (edgeTracks.length) {
                return edgePayload;
              }
            }
          } finally {
            clearTimeout(edgeTimeoutId);
          }
        } catch {
          // Edge worker fallback attempt failed
        }
      }

      if (payload && tracks.length) {
        return payload;
      }

      const err = new Error('No tracks returned from music API');
      err.status = response?.status || 0;
      throw err;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  fetchRecentViaJsonp(limit = 10) {
    if (!this.publicApiKey || !globalThis.document) {
      return Promise.reject(new Error('Last.fm direct fallback is not available'));
    }

    return new Promise((resolve, reject) => {
      const callbackName = `__assistMeLastfm${Date.now()}${Math.random().toString(36).slice(2)}`;
      const script = globalThis.document.createElement('script');
      const cleanup = () => {
        globalThis.clearTimeout(timeoutId);
        delete globalThis[callbackName];
        script.remove();
      };
      const params = new URLSearchParams({
        method: 'user.getrecenttracks',
        user: this.USERNAME,
        api_key: this.publicApiKey,
        format: 'json',
        limit: String(limit),
        callback: callbackName,
      });
      const timeoutId = globalThis.setTimeout(() => {
        cleanup();
        reject(new Error('Last.fm direct fallback timed out'));
      }, LASTFM_JSONP_TIMEOUT_MS);

      globalThis[callbackName] = payload => {
        cleanup();
        resolve(payload);
      };

      script.async = true;
      script.src = `https://ws.audioscrobbler.com/2.0/?${params.toString()}`;
      script.onerror = () => {
        cleanup();
        reject(new Error('Last.fm direct fallback failed'));
      };

      globalThis.document.head.appendChild(script);
    });
  }

  async fetchRecent() {
    // Local cache is for first paint only — never re-apply it on every 20s poll
    // (that flickered day-old scrobbles over live Now Playing).
    if (!this._hydratedFromLocal) {
      this.hydrateFromLocalCache();
    }

    const apiCoolingDown = this.isApiHostCoolingDown();

    if (!apiCoolingDown) {
      try {
        const payload = await this.fetchRecentFromProxy(10);
        if (this.applyRecentPayload(payload, 'proxy')) {
          return;
        }
      } catch (error) {
        this.markApiHostTransientFailure(Number(error?.status) || 0);
      }
    }

    // If local/origin proxy failed or cooled down, query the Cloudflare edge worker directly
    try {
      const edgeUrl = `https://assistme-chat.mangeshraut712.workers.dev/api/music/recent?user=${encodeURIComponent(this.USERNAME)}&limit=10&_=${Date.now()}`;
      const edgeRes = await fetch(edgeUrl, {
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      if (edgeRes && edgeRes.ok) {
        const edgePayload = await edgeRes.json();
        if (this.applyRecentPayload(edgePayload, 'edge-direct')) {
          return;
        }
      }
    } catch {
      // Quiet fail to next fallback
    }

    if (this.publicApiKey) {
      try {
        const payload = await this.fetchRecentViaJsonp(10);
        if (this.applyRecentPayload(payload, 'direct-jsonp')) {
          return;
        }
      } catch {
        // Quiet fail
      }
    }

    if (this.cachedTracks?.length) {
      this.updateHero(this.cachedTracks[0]);
      this.updateCurrently(this.cachedTracks);
      this.updateListenNowMini(this.cachedListenNow);
      return;
    }

    this.showEmptyState();
  }

  setHeroMusicState(state = 'loading') {
    if (!this.hero?.musicCard) return;
    this.hero.musicCard.dataset.musicState = state;
    this.syncAudioPlayerUI();
  }

  isMusicPick(track) {
    return CURATED_FALLBACK_TRACKS.includes(track) || this.curatedTracks?.includes(track);
  }

  updateHero(track) {
    if (!this.hero) return;

    const trackName = track?.name || 'Unknown Track';
    const artistName = this.getArtistName(track);
    const isNowPlaying = track?.['@attr']?.nowplaying === 'true';
    const trackId = `${trackName}::${artistName}`;
    const originalArtwork = this.getBestImage(track, ['extralarge', 'large', 'medium']);
    const compactArtwork = this.getHeroArtworkUrl(originalArtwork);
    const artwork = compactArtwork === this._failedHeroArtwork ? originalArtwork : compactArtwork;
    this._heroOriginalArtwork = originalArtwork;
    this._heroCompactArtwork = artwork !== originalArtwork ? artwork : '';

    const usableArtwork = this.isUsableArtwork(artwork) && this.isSafeHttpsUrl(artwork);
    const placeholder = this.getArtworkPlaceholder();

    this._currentTrackData = track;
    this.hero.albumArt.dataset.trackId = trackId;

    // Detect track change — paint usable art immediately (or placeholder).
    if (this._currentTrackId !== trackId) {
      if (this.isAudioPlaying) {
        this.stopAudioPreview();
      }
      this.currentPreviewUrl = '';
      if (this.hero.previewTag) this.hero.previewTag.textContent = '30s Preview';
      this._currentTrackId = trackId;
      this.hero.albumArt.src = usableArtwork ? artwork : placeholder;
      this.updateAudioProgress(0, 30);
    } else if (usableArtwork && this.hero.albumArt.src !== artwork) {
      this.hero.albumArt.src = artwork;
    }

    this.hero.trackName.textContent = trackName;
    this.hero.trackName.title = trackName;
    this.hero.artistName.textContent = artistName;
    this.hero.artistName.title = artistName;
    if (this.hero.statusText) {
      this.hero.statusText.textContent = this.isMusicPick(track)
        ? 'Music pick'
        : isNowPlaying
          ? 'Now Playing'
          : 'Recently played';
    }
    if (this.hero.spotifyLink) {
      const spotifyUrl = this.buildSpotifySearchUrl(trackName, artistName);
      this.hero.spotifyLink.href = spotifyUrl;
      this.hero.spotifyLink.setAttribute(
        'aria-label',
        `Open ${trackName} by ${artistName} on Spotify`
      );
      this.hero.spotifyLink.title = `Open on Spotify`;
      this.hero.spotifyLink.hidden = false;
    }
    if (this.hero.appleLink) {
      const appleUrl =
        track?.apple_music_url ||
        `https://music.apple.com/us/search?term=${encodeURIComponent(
          `${trackName} ${artistName}`.trim()
        )}`;
      this.hero.appleLink.href = appleUrl;
      this.hero.appleLink.setAttribute(
        'aria-label',
        `Open ${trackName} by ${artistName} on Apple Music`
      );
      this.hero.appleLink.title = `Open on Apple Music`;
    }

    if (track?.preview_url || track?.previewUrl) {
      this.currentPreviewUrl = track.preview_url || track.previewUrl;
    }
    if (track?.genre && this.hero.previewTag) {
      this.hero.previewTag.textContent = track.genre;
    }

    this.hero.albumArt.alt = `${trackName} by ${artistName}`;
    this.setHeroMusicState(isNowPlaying ? 'playing' : 'recent');
    this.updateAmbientGlow(usableArtwork ? artwork : '');

    this.hydrateFallbackArtwork(this.hero.albumArt, track, {
      fallbackUrl: usableArtwork ? artwork : '',
      trackId,
    });

    // Fetch rich Apple Music details (preview audio + direct Apple Music link + genre)
    this.fetchAppleMusicDetails(trackName, artistName).then(details => {
      if (this._currentTrackId !== trackId || !details) return;
      if (details.previewUrl) {
        this.currentPreviewUrl = details.previewUrl;
      }
      if (details.appleMusicUrl && this.hero.appleLink) {
        this.hero.appleLink.href = details.appleMusicUrl;
      }
      if (details.genre && this.hero.previewTag) {
        this.hero.previewTag.textContent = details.genre;
      }
      if (details.artwork) {
        this.updateAmbientGlow(details.artwork);
      }
    });

    window.dispatchEvent(new CustomEvent('liquid-glass:sync-chrome'));
  }

  updateListenNowMini(_listenNow = null) {
    // Listen Now mini chrome removed — keep shelf simple (Apple Music style).
    if (this.currently?.listenNowMini) {
      this.currently.listenNowMini.hidden = true;
    }
  }

  populateFeaturedTrack(_track, _isNowPlaying) {
    // Featured card no longer renders differently from the shelf cards.
    if (this.currently?.nowPlayingCard) {
      this.setCardVisibility(this.currently.nowPlayingCard, false);
    }
  }

  isSafeHttpsUrl(value) {
    try {
      const parsed = new URL(String(value || ''), 'https://example.invalid');
      return parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }

  trackNotes(track, title, artist, status) {
    const pick = CURATED_FALLBACK_TRACKS.find(
      item => item.name === title && this.getArtistName(item) === artist
    );
    const album =
      typeof track.album === 'string' ? track.album : track.album?.['#text'] || track.album?.name;
    const date = new Date(Number(track.date?.uts) * 1000);
    // Allow a small clock difference between the feed and the visitor's device.
    const latestValidPlay = Date.now() + 5 * 60 * 1000;
    const played =
      status === 'Recent' && date.getTime() > 0 && date.getTime() <= latestValidPlay
        ? date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
        : '';
    return {
      key: JSON.stringify([title, artist]),
      title,
      artist,
      status,
      played,
      timestamp: played ? date.getTime() : null,
      genre: (typeof track.genre === 'string' && track.genre) || pick?.genre,
      album: album || pick?.album?.['#text'],
      cue:
        pick?.cue ||
        (album
          ? 'Play the next track on the album. Does it carry over a rhythm, a sound or a mood from this one?'
          : 'Follow one instrument from the opening to the final bars. When does it take the lead?'),
      milestone: pick?.milestone,
      source: pick?.source,
      sourceUrl: pick?.sourceUrl,
    };
  }

  renderMusicShelf(tracks = []) {
    if (!this.currently?.recentContainer) return;

    const fragment = document.createDocumentFragment();

    const notes = [];
    tracks.forEach(item => {
      const track = item.track || item;
      const trackName = track?.name || 'Unknown Track';
      const artistName = this.getArtistName(track);
      const artwork = this.getBestImage(track);
      const fallback = this.getArtworkPlaceholder();
      const link = this.buildSpotifySearchUrl(trackName, artistName);
      const isNowPlaying = item.state === 'now-playing';
      const badgeText = this.isMusicPick(track)
        ? 'Music pick'
        : isNowPlaying
          ? 'Now Playing'
          : 'Recent';
      notes.push(this.trackNotes(track, trackName, artistName, badgeText));
      const actionText = isNowPlaying ? 'Listen' : 'View';
      const actionIcon = isNowPlaying ? 'fa-play' : 'fa-arrow-up-right-from-square';

      const card = document.createElement('div');
      card.className = `media-card currently-music-card recent-track-card ${
        isNowPlaying ? 'is-now-playing' : 'is-recent'
      }`;

      const poster = document.createElement('div');
      poster.className = 'media-poster';

      const img = document.createElement('img');
      img.alt = trackName;
      img.className = 'recent-track-img';
      img.loading = 'lazy';
      img.decoding = 'async';
      const trackKey = `${trackName}::${artistName}`;
      img.dataset.trackId = trackKey;
      img.src = this.isSafeHttpsUrl(artwork) && this.isUsableArtwork(artwork) ? artwork : fallback;
      img.addEventListener(
        'error',
        () => {
          if (img.src !== fallback) img.src = fallback;
        },
        { once: true }
      );
      if (this.needsArtworkHydration(img.src)) {
        this.hydrateFallbackArtwork(img, track, {
          fallbackUrl: this.isUsableArtwork(artwork) ? artwork : '',
          trackId: trackKey,
        });
      }

      const badge = document.createElement('span');
      badge.className = `media-badge playing${isNowPlaying ? ' is-live' : ''}`;
      badge.textContent = badgeText;

      poster.append(img, badge);

      const info = document.createElement('div');
      info.className = 'media-info';

      const title = document.createElement('h4');
      title.textContent = trackName;
      const artist = document.createElement('p');
      artist.textContent = artistName;

      const action = document.createElement('a');
      action.href = link;
      action.target = '_blank';
      action.rel = 'noopener';
      action.className = 'watch-btn';
      action.setAttribute('aria-label', `Open ${trackName} by ${artistName}`);
      action.innerHTML = `<i class="fas ${actionIcon}" aria-hidden="true"></i><span></span>`;
      const actionLabel = action.querySelector('span');
      if (actionLabel) actionLabel.textContent = actionText;

      info.append(title, artist, action);
      card.append(poster, info);
      fragment.append(card);
    });

    const history = notes.filter(item => item.timestamp).sort((a, b) => b.timestamp - a.timestamp);
    for (const item of notes) {
      const earlier = history.find(
        entry =>
          item.status === 'Now Playing' || (item.timestamp && entry.timestamp < item.timestamp)
      );
      if (earlier) item.preceding = earlier.title + ' · ' + earlier.artist;
    }
    const focusBeforeRefresh = document.activeElement;
    this.currently.recentContainer.replaceChildren(fragment);
    bindMediaNotes(
      this.currently.recentContainer.closest('#music-grid'),
      notes,
      focusBeforeRefresh
    );
  }

  updateCurrently(tracks) {
    if (!this.currently) return;

    const trackList =
      Array.isArray(tracks) && tracks.length
        ? tracks
        : this.cachedTracks?.length
          ? this.cachedTracks
          : CURATED_FALLBACK_TRACKS;

    const nowPlaying = trackList.find(track => track?.['@attr']?.nowplaying === 'true');
    const songs = this.distinctSongs(nowPlaying ? [nowPlaying, ...trackList] : trackList);
    const shelfTracks = songs.slice(0, 6).map(track => ({
      track,
      state: track === nowPlaying ? 'now-playing' : 'recent',
    }));

    this.setCardVisibility(this.currently.loadingEl, false);
    this.setCardVisibility(this.currently.emptyEl, false);

    if (shelfTracks.length > 0) {
      this.populateFeaturedTrack(songs[0], Boolean(nowPlaying));
      this.renderMusicShelf(shelfTracks);
    }
  }

  showHeroLoadingState() {
    if (!this.hero) return;
    this.hero.statusText.textContent = 'Listening';
    this.hero.trackName.textContent = 'Loading…';
    this.hero.artistName.textContent = 'Music';
    this.setHeroMusicState('loading');
  }

  showHeroEmptyState() {
    if (!this.hero) return;
    this.hero.statusText.textContent = 'Not Playing';
    this.hero.trackName.textContent = 'No recent plays';
    this.hero.artistName.textContent = 'Music';
    this.setHeroMusicState('empty');
  }

  showLoadingState() {
    if (!this.cachedTracks?.length && !this.currently?.recentContainer?.children?.length) {
      this.showHeroLoadingState();
      if (this.currently) {
        this.setCardVisibility(this.currently.loadingEl, true);
        this.setCardVisibility(this.currently.emptyEl, false);
      }
    }
  }

  showEmptyState() {
    // Never show an empty void or solitary broken card.
    // Always fall back to curated tracks!
    if (!this.cachedTracks?.length) {
      this.cachedTracks = CURATED_FALLBACK_TRACKS;
    }
    this.updateHero(this.cachedTracks[0]);
    if (this.currently) {
      this.updateCurrently(this.cachedTracks);
    }
  }

  scheduleNextPoll(delayMs) {
    if (this.intervalId) {
      clearTimeout(this.intervalId);
      this.intervalId = null;
    }
    const isNowPlaying = this.cachedTracks?.[0]?.['@attr']?.nowplaying === 'true';
    const interval = delayMs || (isNowPlaying ? 1000 : 2500);
    this.intervalId = globalThis.setTimeout(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        this.fetchRecent().finally(() => {
          if (this.started) {
            this.scheduleNextPoll();
          }
        });
      } else if (this.started) {
        this.scheduleNextPoll(4000);
      }
    }, interval);
  }

  start() {
    if (this.started) return;
    this.started = true;
    ensureLastFmPreconnect();
    if (!this.cachedTracks?.length) {
      const restored = this.hydrateFromLocalCache();
      if (!restored) {
        this.cachedTracks = CURATED_FALLBACK_TRACKS;
        this.updateHero(CURATED_FALLBACK_TRACKS[0]);
        if (this.currently) {
          this.updateCurrently(CURATED_FALLBACK_TRACKS);
        }
      }
    }
    this.fetchRecent().finally(() => {
      this.scheduleNextPoll();
    });

    if (typeof document !== 'undefined' && !this._visibilityHandlerBound) {
      this._visibilityHandlerBound = true;
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && this.started) {
          this.fetchRecent();
          this.scheduleNextPoll();
        }
      });
      window.addEventListener('focus', () => {
        if (this.started) {
          this.fetchRecent();
          this.scheduleNextPoll();
        }
      });
      const musicTab = document.getElementById('currently-tab-music');
      if (musicTab && !musicTab.dataset.syncBound) {
        musicTab.dataset.syncBound = '1';
        musicTab.addEventListener('click', () => {
          this.fetchRecent();
        });
      }
      const statusRow = document.querySelector('#home #music-card .status-row');
      if (statusRow && !statusRow.dataset.syncBound) {
        statusRow.dataset.syncBound = '1';
        statusRow.style.cursor = 'pointer';
        statusRow.title = 'Click to refresh live music scrobbles';
        statusRow.addEventListener('click', e => {
          e.stopPropagation();
          this.fetchRecent();
        });
      }
    }
  }
}

const lastFmService = new LastFmService();
globalThis.lastFmService = lastFmService;

function initLastFmService() {
  if (isPerformanceAudit()) {
    return;
  }

  const heroElements = {
    trackName: document.getElementById('track-name'),
    artistName: document.getElementById('artist-name'),
    albumArt: document.getElementById('album-art'),
    statusText: document.getElementById('status-text'),
    playingIndicator: document.getElementById('playing-indicator'),
    musicCard: document.getElementById('music-card'),
    ambientGlow: document.getElementById('music-ambient-glow'),
    previewBtn: document.getElementById('music-preview-btn'),
    previewIcon: document.getElementById('music-preview-icon'),
    appleLink: document.getElementById('music-apple-link'),
    spotifyLink: document.getElementById('music-spotify-link'),
    statusLiveDot: document.getElementById('status-live-dot'),
    audioBadge: document.getElementById('apple-audio-badge'),
    scrubberTrack: document.getElementById('music-scrubber-track'),
    scrubberFill: document.getElementById('music-scrubber-fill'),
    scrubberThumb: document.getElementById('music-scrubber-thumb'),
    timeCurrent: document.getElementById('music-time-current'),
    timeDuration: document.getElementById('music-time-duration'),
    previewTag: document.getElementById('music-preview-tag'),
  };

  if (heroElements.trackName && heroElements.albumArt) {
    lastFmService.initHero(heroElements);
  }

  const currentlyElements = {
    loadingEl: document.getElementById('music-loading'),
    emptyEl: document.getElementById('music-empty'),
    nowPlayingCard: document.getElementById('now-playing-card'),
    nowPlayingTrack: document.getElementById('now-playing-track'),
    nowPlayingArtist: document.getElementById('now-playing-artist'),
    nowPlayingImg: document.getElementById('now-playing-img'),
    nowPlayingLink: document.getElementById('now-playing-link'),
    nowPlayingBadge: document.getElementById('now-playing-badge'),
    recentContainer: document.getElementById('recent-tracks-container'),
  };

  if (currentlyElements.loadingEl) {
    lastFmService.initCurrently(currentlyElements);
  }

  lastFmService.start();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initLastFmService, { once: true });
} else {
  initLastFmService();
}

export default lastFmService;
