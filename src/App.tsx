/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useRef, createContext, useContext } from 'react';
import { BrowserRouter, Routes, Route, Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { 
  BookOpen, 
  PenTool, 
  Settings, 
  LogIn, 
  LogOut, 
  User, 
  ChevronRight, 
  ChevronLeft,
  Sparkles, 
  CheckCircle, 
  AlertCircle, 
  Trash2, 
  Eye, 
  Edit3, 
  RotateCcw, 
  FileText, 
  TrendingUp, 
  Grid, 
  Search, 
  ArrowLeft,
  X,
  Plus,
  RefreshCw,
  Award,
  Check,
  Image as ImageIcon,
  MessageSquare,
  Share2,
  Copy,
  ExternalLink,
  Code, Film, Bot, Globe, Clock
} from 'lucide-react';

import {useIndexAudit, AuditResultView} from './IndexAudit';
import MiloAdSlot from './MovieAd';
import MovieAgentPanel from './MovieAgentPanel';
import {canonicalTheme,imageMatchesTheme,imageMatchesSearch,paginate,articleLength,PAGE_SIZE,ARCHIVE_THEMES,archiveTheme,archivePage,archivePath,ARCHIVE_PAGE_SIZE} from './lib/content';
import {auth,authFetch} from './lib/firebase';
import {onAuthStateChanged,signInWithEmailAndPassword,createUserWithEmailAndPassword,signOut} from 'firebase/auth';

// --- TS INTERFACES ---
interface UserSession {
  uid: string;
  email: string;
}

interface PostSection {
  heading: string;
  paragraphs: string[];
  imageId?: string;
  caption?: string;
}

interface PostContent {
  title?: string;
  description?: string;
  intro?: string;
  sections?: PostSection[];
  summary?: string;
  tags?: string[];
  sources?: {title:string;url:string}[];
}

interface BlogPost {
  id: number;
  owner: string;
  theme: string;
  title: string;
  description: string;
  content: string; // JSON String
  status: 'published' | 'draft' | 'deleted';
  created: string;
  updated: string;
  published: string;
  version: number;
  coverImageId?:string;
  coverImageCaption?:string;
  scheduledAt?:string;
}

interface ReviewResult {
  score: number;
  strengths: string[];
  weaknesses: string[];
  improvedText: PostContent;
}

interface GalleryImage {
  id: string;
  title: string;
  destination: string;
  tags: string[];
  prompt?: string;
  ratio?: string;
  previewUrl: string;
  createdAt?:string;
  userHint?: string;
}

// --- TOAST CONTEXT ---
interface ToastItem {
  id: number;
  message: string;
  type: 'info' | 'success' | 'error';
}

const ToastContext = createContext<{
  showToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}>({
  showToast: () => {}
});

function useToast() {
  return useContext(ToastContext);
}

function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const showToast = (message: string, type: 'info' | 'success' | 'error' = 'info') => {
    const id = Date.now() + Math.random();
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 4000);
  };

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className="fixed top-5 left-1/2 -translate-x-1/2 z-50 flex flex-col gap-2 pointer-events-none max-w-md w-11/12">
        {toasts.map(t => (
          <div
            key={t.id}
            className={`pointer-events-auto px-4 py-3 rounded-2xl shadow-xl flex items-center justify-between gap-3 text-xs font-bold transition-all border animate-in fade-in slide-in-from-top-3 ${
              t.type === 'error'
                ? 'bg-rose-900/95 text-rose-50 border-rose-700/60 shadow-rose-950/20'
                : t.type === 'success'
                ? 'bg-emerald-900/95 text-emerald-50 border-emerald-700/60 shadow-emerald-950/20'
                : 'bg-slate-900/95 text-white border-slate-700/60 shadow-slate-950/20'
            }`}
          >
            <div className="flex items-center gap-2.5">
              {t.type === 'error' ? (
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              ) : t.type === 'success' ? (
                <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <Sparkles className="w-4 h-4 text-indigo-400 shrink-0" />
              )}
              <span className="leading-snug">{t.message}</span>
            </div>
            <button
              onClick={() => setToasts(prev => prev.filter(x => x.id !== t.id))}
              className="text-white/60 hover:text-white cursor-pointer ml-2"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

// --- AUTH CONTEXT ---
interface AuthContextType {
  user: UserSession | null;
  loading: boolean;
  login: (e: string, p: string) => Promise<void>;
  register: (e: string, p: string) => Promise<void>;
  demoLogin: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}

// Resilient API response parser that safely handles JSON or server HTML errors
async function safeApiCall(url: string, options?: RequestInit) {
  const res = await authFetch(url, options);
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      const data = await res.json();
      if (!res.ok || data.error) {
        throw new Error(data.error || `요청 실패 (${res.status})`);
      }
      return data;
    } catch (e: any) {
      throw new Error(e.message || '응답 데이터 파싱 실패');
    }
  }

  // Non-JSON response (e.g., HTML from proxy or Vercel rewrite)
  const text = await res.text();
  console.warn('Non-JSON response from ' + url + ':', text.slice(0, 200));
  if (!res.ok) {
    throw new Error(`서버 응답 상태코드 (${res.status}). 잠시 후 다시 시도해 주세요.`);
  }
  throw new Error('서버에서 올바른 JSON 형식 데이터를 반환하지 않았습니다.');
}

function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserSession | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(()=>onAuthStateChanged(auth,current=>{setUser(current?{uid:current.uid,email:current.email||''}:null);setLoading(false);}),[]);
  const login=async(email:string,password:string)=>{await signInWithEmailAndPassword(auth,email.trim(),password);};
  const register=async(email:string,password:string)=>{await createUserWithEmailAndPassword(auth,email.trim(),password);};
  const demoLogin=async()=>{throw new Error('실제 Firebase 계정으로 로그인해주세요.');};
  const logout=async()=>{await signOut(auth);};

  return (
    <AuthContext.Provider value={{ user, loading, login, register, demoLogin, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

// --- BLOG EXPORT HELPERS & MODAL (네이버 블로그 / 티스토리 / 브런치 서식 내보내기) ---
type ExportPlatform = 'naver' | 'tistory' | 'brunch';

function generateExportHtml(post: any, platform: ExportPlatform): string {
  let contentObj: PostContent = {};
  try {
    contentObj = typeof post.content === 'string' ? JSON.parse(post.content) : (post.content || {});
  } catch {}

  const origin = window.location.origin;
  const sections = contentObj.sections || [];
  const tags = contentObj.tags || [];

  if (platform === 'naver') {
    return `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif; max-width: 720px; margin: 0 auto; line-height: 1.85; color: #334155;">
  <p style="font-size: 13px; font-weight: 700; color: #03c75a; margin: 0 0 8px 0;">[${post.theme || '라이프'}]</p>
  <h1 style="font-size: 26px; font-weight: 800; color: #0f172a; line-height: 1.35; margin: 0 0 12px 0;">${post.title || ''}</h1>
  <p style="font-size: 14px; color: #64748b; margin: 0 0 24px 0;">${post.description || ''}</p>
  
  ${contentObj.intro ? `
  <div style="background-color: #f8fafc; border-left: 4px solid #03c75a; padding: 16px 20px; border-radius: 0 10px 10px 0; margin: 24px 0; font-size: 15px; color: #334155; font-style: italic;">
    "${contentObj.intro}"
  </div>` : ''}

  <div style="margin: 28px 0;">
    ${sections.map((s: any) => `
      <div style="margin-bottom: 36px;">
        <h2 style="font-size: 19px; font-weight: 700; color: #0f172a; margin: 28px 0 14px 0; border-bottom: 2px solid #03c75a; padding-bottom: 6px; display: inline-block;">
          ${s.heading}
        </h2>
        ${s.imageId ? `
        <div style="margin: 18px 0; text-align: center;">
          <img src="${origin}/api/hub/${s.imageId}" alt="${s.heading}" style="max-width: 100%; border-radius: 12px; box-shadow: 0 4px 12px rgba(0,0,0,0.06);" />
          ${s.caption ? `<p style="font-size: 12px; color: #94a3b8; margin-top: 8px; font-style: italic;">📷 ${s.caption}</p>` : ''}
        </div>` : ''}
        ${(s.paragraphs || []).map((p: string) => `
          <p style="font-size: 15px; line-height: 1.9; color: #334155; margin: 12px 0;">${p}</p>
        `).join('')}
      </div>
    `).join('')}
  </div>

  ${contentObj.summary ? `
  <div style="background-color: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 14px; padding: 20px; margin: 32px 0; color: #166534;">
    <h3 style="font-size: 15px; font-weight: 700; color: #03c75a; margin: 0 0 8px 0;">🌿 에디터 추천 포인트 & 총평</h3>
    <p style="font-size: 14px; line-height: 1.8; margin: 0;">${contentObj.summary}</p>
  </div>` : ''}

  ${tags.length > 0 ? `
  <div style="margin-top: 30px; padding-top: 16px; border-top: 1px dashed #e2e8f0;">
    <p style="font-size: 13px; font-weight: 700; color: #03c75a; margin: 0;">
      ${tags.map((t: string) => `#${t.replace(/^#/, '')}`).join(' ')}
    </p>
  </div>` : ''}
</div>`;
  }

  if (platform === 'tistory') {
    return `<div class="tistory-post-wrap" style="max-width: 760px; margin: 0 auto; line-height: 1.9; color: #333;">
  <p style="font-size: 13px; color: #ee6c4d; font-weight: bold; margin: 0 0 8px 0;">[${post.theme || '카테고리'}]</p>
  <h1 style="font-size: 28px; font-weight: bold; margin: 0 0 12px 0; color: #111;">${post.title || ''}</h1>
  <p style="font-size: 15px; color: #777; margin: 0 0 30px 0;">${post.description || ''}</p>

  ${contentObj.intro ? `
  <blockquote style="margin: 24px 0; padding: 16px 20px; border-left: 4px solid #ee6c4d; background: #fafafa; color: #555; font-style: italic;">
    ${contentObj.intro}
  </blockquote>` : ''}

  ${sections.map((s: any) => `
    <h2 style="font-size: 20px; font-weight: bold; color: #222; margin: 32px 0 16px 0;">${s.heading}</h2>
    ${s.imageId ? `
    <figure style="margin: 20px 0; text-align: center;">
      <img src="${origin}/api/hub/${s.imageId}" alt="${s.heading}" style="max-width: 100%; border-radius: 8px;" />
      ${s.caption ? `<figcaption style="font-size: 12px; color: #888; margin-top: 6px;">${s.caption}</figcaption>` : ''}
    </figure>` : ''}
    ${(s.paragraphs || []).map((p: string) => `
      <p style="font-size: 15px; line-height: 1.9; margin: 12px 0;">${p}</p>
    `).join('')}
  `).join('')}

  ${contentObj.summary ? `
  <div style="background: #fff7ed; border-left: 4px solid #ee6c4d; padding: 18px 20px; margin: 36px 0; border-radius: 4px;">
    <h3 style="font-size: 15px; font-weight: bold; color: #ee6c4d; margin: 0 0 8px 0;">💡 요약 및 에디터 소감</h3>
    <p style="font-size: 14px; margin: 0; color: #555;">${contentObj.summary}</p>
  </div>` : ''}

  ${tags.length > 0 ? `
  <div style="margin-top: 36px; padding-top: 16px; border-top: 1px solid #eee;">
    <p style="font-size: 13px; color: #ee6c4d; font-weight: bold; margin: 0;">
      ${tags.map((t: string) => `#${t.replace(/^#/, '')}`).join(' ')}
    </p>
  </div>` : ''}
</div>`;
  }

  // Brunch
  return `<div class="brunch-post-wrap" style="font-family: 'Noto Serif KR', Georgia, serif; max-width: 680px; margin: 0 auto; line-height: 2.1; color: #2c3e50;">
  <p style="font-size: 12px; letter-spacing: 2px; color: #95a5a6; text-transform: uppercase; margin: 0 0 8px 0;">${post.theme || 'BRUNCH ESSAY'}</p>
  <h1 style="font-size: 32px; font-weight: 300; letter-spacing: -0.5px; margin: 0 0 16px 0; color: #1a252f; line-height: 1.35;">${post.title || ''}</h1>
  <p style="font-size: 15px; color: #7f8c8d; font-weight: 300; margin: 0 0 40px 0; line-height: 1.8;">${post.description || ''}</p>
  <div style="width: 40px; height: 1px; background: #bdc3c7; margin: 30px 0;"></div>

  ${contentObj.intro ? `
  <div style="font-size: 16px; color: #576574; margin: 30px 0; font-style: italic; letter-spacing: -0.2px;">
    ${contentObj.intro}
  </div>` : ''}

  ${sections.map((s: any) => `
    <h2 style="font-size: 21px; font-weight: 400; color: #2c3e50; margin: 44px 0 20px 0; letter-spacing: -0.3px;">${s.heading}</h2>
    ${s.imageId ? `
    <div style="margin: 28px 0; text-align: center;">
      <img src="${origin}/api/hub/${s.imageId}" alt="${s.heading}" style="max-width: 100%; border-radius: 4px;" />
      ${s.caption ? `<p style="font-size: 12px; color: #95a5a6; margin-top: 8px;">${s.caption}</p>` : ''}
    </div>` : ''}
    ${(s.paragraphs || []).map((p: string) => `
      <p style="font-size: 15px; line-height: 2.1; margin: 18px 0; color: #34495e;">${p}</p>
    `).join('')}
  `).join('')}

  ${contentObj.summary ? `
  <div style="margin: 48px 0; padding: 24px; background-color: #fbfbfc; border-radius: 4px; border: 1px solid #f0f0f2;">
    <h3 style="font-size: 14px; font-weight: 600; color: #2c3e50; margin: 0 0 10px 0;">에디터 노트</h3>
    <p style="font-size: 14px; color: #7f8c8d; margin: 0; line-height: 1.9;">${contentObj.summary}</p>
  </div>` : ''}

  ${tags.length > 0 ? `
  <div style="margin-top: 40px; padding-top: 20px; border-top: 1px solid #eee;">
    <p style="font-size: 13px; color: #7f8c8d; margin: 0;">
      ${tags.map((t: string) => `#${t.replace(/^#/, '')}`).join(' ')}
    </p>
  </div>` : ''}
</div>`;
}

function generateExportText(post: any, platform: ExportPlatform): string {
  let contentObj: PostContent = {};
  try {
    contentObj = typeof post.content === 'string' ? JSON.parse(post.content) : (post.content || {});
  } catch {}

  const sections = contentObj.sections || [];
  const tags = contentObj.tags || [];
  const origin = window.location.origin;

  let text = `[${post.theme || '테마'}] ${post.title}\n\n`;
  if (post.description) text += `${post.description}\n\n`;
  if (contentObj.intro) text += `"${contentObj.intro}"\n\n--------------------\n\n`;

  sections.forEach((s: any, idx: number) => {
    text += `[섹션 ${idx + 1}] ${s.heading}\n\n`;
    if (s.imageId) {
      text += `[사진 첨부: ${origin}/api/hub/${s.imageId}]\n`;
      if (s.caption) text += `(사진 캡션: ${s.caption})\n\n`;
    }
    (s.paragraphs || []).forEach((p: string) => {
      text += `${p}\n\n`;
    });
  });

  if (contentObj.summary) {
    text += `--------------------\n🌿 에디터 요약 & 소감\n${contentObj.summary}\n\n`;
  }

  if (tags.length > 0) {
    text += tags.map((t: string) => `#${t.replace(/^#/, '')}`).join(' ');
  }

  return text;
}

interface BlogExportModalProps {
  post: any;
  isOpen: boolean;
  onClose: () => void;
}

function BlogExportModal({ post, isOpen, onClose }: BlogExportModalProps) {
  const { showToast } = useToast();
  const [platform, setPlatform] = useState<ExportPlatform>('naver');
  const [viewMode, setViewMode] = useState<'preview' | 'html' | 'text'>('preview');
  const [copied, setCopied] = useState<string | null>(null);

  if (!isOpen || !post) return null;

  const htmlContent = generateExportHtml(post, platform);
  const textContent = generateExportText(post, platform);

  const platforms: { id: ExportPlatform; name: string; tag: string; badgeBg: string; activeBorder: string; link: string; linkName: string }[] = [
    {
      id: 'naver',
      name: '네이버 블로그',
      tag: '스마트에디터 ONE 서식',
      badgeBg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      activeBorder: 'border-emerald-500 bg-emerald-50/40 text-emerald-900',
      link: 'https://blog.naver.com/',
      linkName: '네이버 블로그 바로가기'
    },
    {
      id: 'tistory',
      name: '티스토리',
      tag: '모던 웹 HTML 서식',
      badgeBg: 'bg-orange-50 text-orange-700 border-orange-200',
      activeBorder: 'border-orange-500 bg-orange-50/40 text-orange-900',
      link: 'https://www.tistory.com/',
      linkName: '티스토리 바로가기'
    },
    {
      id: 'brunch',
      name: '브런치스토리',
      tag: '감성 에세이 서식',
      badgeBg: 'bg-slate-100 text-slate-800 border-slate-300',
      activeBorder: 'border-slate-800 bg-slate-100/60 text-slate-900',
      link: 'https://brunch.co.kr/',
      linkName: '브런치스토리 바로가기'
    }
  ];

  const currentPlatformInfo = platforms.find(p => p.id === platform)!;

  const handleCopyRichText = async () => {
    try {
      const htmlBlob = new Blob([htmlContent], { type: 'text/html' });
      const textBlob = new Blob([textContent], { type: 'text/plain' });

      if (navigator.clipboard && window.ClipboardItem) {
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/html': htmlBlob,
            'text/plain': textBlob
          })
        ]);
      } else {
        await navigator.clipboard.writeText(textContent);
      }
      setCopied('rich');
      setTimeout(() => setCopied(null), 3000);
      showToast(`${currentPlatformInfo.name} 맞춤 서식이 클립보드에 복사되었습니다! 에디터에서 Ctrl+V(붙여넣기) 하세요.`, 'success');
    } catch {
      await navigator.clipboard.writeText(textContent);
      setCopied('rich');
      setTimeout(() => setCopied(null), 3000);
      showToast('텍스트가 클립보드에 복사되었습니다.', 'info');
    }
  };

  const handleCopyHtml = async () => {
    await navigator.clipboard.writeText(htmlContent);
    setCopied('html');
    setTimeout(() => setCopied(null), 3000);
    showToast('HTML 코드가 복사되었습니다. HTML 모드에 붙여넣기 하세요.', 'success');
  };

  const handleCopyText = async () => {
    await navigator.clipboard.writeText(textContent);
    setCopied('text');
    setTimeout(() => setCopied(null), 3000);
    showToast('순수 텍스트가 복사되었습니다.', 'success');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl max-w-3xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <span className="p-1.5 bg-emerald-100 text-emerald-800 rounded-lg">
                <Share2 className="w-4 h-4" />
              </span>
              <h2 className="text-base font-extrabold text-slate-900">블로그 원클릭 서식 내보내기</h2>
              <span className="text-[10px] font-bold px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded-md border border-indigo-100">
                #{post.id} {post.theme}
              </span>
            </div>
            <p className="text-xs text-slate-400">네이버 블로그, 티스토리, 브런치 서식에 맞춰 한 번의 클릭으로 클립보드에 복사합니다.</p>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 rounded-xl hover:bg-slate-200/50 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Platform Selector Tabs */}
        <div className="px-6 pt-4 pb-3 bg-white border-b border-slate-100">
          <div className="grid grid-cols-3 gap-3">
            {platforms.map(p => {
              const isActive = platform === p.id;
              return (
                <button
                  key={p.id}
                  onClick={() => setPlatform(p.id)}
                  className={`p-3 rounded-2xl border-2 text-left transition cursor-pointer flex flex-col justify-between ${
                    isActive
                      ? p.activeBorder + ' shadow-xs'
                      : 'border-slate-200 hover:border-slate-300 bg-white text-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-xs">{p.name}</span>
                    {isActive && <Check className="w-3.5 h-3.5 text-current shrink-0" />}
                  </div>
                  <span className="text-[10px] font-medium text-slate-400 mt-1">{p.tag}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Action Bar */}
        <div className="px-6 py-3 bg-slate-50/50 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              onClick={handleCopyRichText}
              className={`px-4 py-2 rounded-xl text-xs font-black shadow-xs transition flex items-center gap-1.5 cursor-pointer ${
                copied === 'rich'
                  ? 'bg-emerald-700 text-white'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white'
              }`}
            >
              {copied === 'rich' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied === 'rich' ? '서식 복사완료!' : '✨ 서식 유지 복사 (원클릭)'}
            </button>

            <button
              onClick={handleCopyHtml}
              className={`px-3 py-2 rounded-xl text-xs font-bold border transition flex items-center gap-1 cursor-pointer ${
                copied === 'html'
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Code className="w-3.5 h-3.5" />
              HTML 코드 복사
            </button>

            <button
              onClick={handleCopyText}
              className={`px-3 py-2 rounded-xl text-xs font-bold border transition flex items-center gap-1 cursor-pointer ${
                copied === 'text'
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              텍스트 복사
            </button>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex p-0.5 bg-slate-200/60 rounded-xl text-[11px] font-bold">
              <button
                onClick={() => setViewMode('preview')}
                className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                  viewMode === 'preview' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                미리보기
              </button>
              <button
                onClick={() => setViewMode('html')}
                className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                  viewMode === 'html' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                HTML
              </button>
              <button
                onClick={() => setViewMode('text')}
                className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                  viewMode === 'text' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                텍스트
              </button>
            </div>

            <a
              href={currentPlatformInfo.link}
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold inline-flex items-center gap-1 transition"
            >
              <span>{currentPlatformInfo.name}</span>
              <ExternalLink className="w-3 h-3 text-slate-400" />
            </a>
          </div>
        </div>

        {/* Content Viewer Body */}
        <div className="flex-1 overflow-y-auto p-6 bg-slate-100/40">
          {viewMode === 'preview' && (
            <div className="bg-white p-6 sm:p-8 rounded-2xl border border-slate-200 shadow-xs">
              <div dangerouslySetInnerHTML={{ __html: htmlContent }} />
            </div>
          )}

          {viewMode === 'html' && (
            <div className="bg-slate-900 text-slate-100 p-4 rounded-2xl font-mono text-xs overflow-x-auto leading-relaxed border border-slate-800">
              <pre>{htmlContent}</pre>
            </div>
          )}

          {viewMode === 'text' && (
            <div className="bg-white p-6 rounded-2xl font-sans text-xs text-slate-700 whitespace-pre-wrap leading-relaxed border border-slate-200">
              {textContent}
            </div>
          )}
        </div>

        {/* Footer Hint */}
        <div className="px-6 py-3.5 bg-emerald-50/70 border-t border-emerald-100/80 flex items-center justify-between text-xs text-emerald-950 font-medium">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              <strong>원클릭 서식 복사</strong> 후 {currentPlatformInfo.name} 글쓰기 창에서 <strong>Ctrl+V</strong>를 누르면 제목·인용구·사진 배치가 서식 그대로 자동 적용됩니다.
            </span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-white border border-emerald-200 text-emerald-800 rounded-xl font-bold hover:bg-emerald-50 transition cursor-pointer shrink-0 ml-3"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}

// --- APP LAYOUT ---
function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  useMovieAutopublish(user);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col font-sans">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-50 shadow-xs">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
          <Link reloadDocument to="/" className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-rose-700 via-rose-600 to-red-500 flex items-center justify-center text-white font-extrabold shadow-sm">
              <Film className="w-5 h-5" />
            </div>
            <div>
              <span className="text-lg font-bold bg-gradient-to-r from-slate-900 to-rose-950 bg-clip-text text-transparent">moviedown</span>
              <span className="text-[10px] block font-semibold text-rose-600 tracking-wider -mt-1 uppercase">GLOBAL ENTERTAINMENT</span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-8 text-sm font-medium">
            <Link reloadDocument to="/" className="text-slate-600 hover:text-indigo-600 transition">웹진</Link>
            {user && (
              <>
                <Link to="/studio" className="text-slate-600 hover:text-indigo-600 transition flex items-center gap-1.5">
                  <PenTool className="w-4 h-4" /> 글 작성
                </Link>
                {isMovieAdmin(user) && <Link to="/milo" className="text-rose-700 flex items-center gap-1.5"><Bot className="w-4 h-4"/> 마일로 에이전트</Link>}
                <Link to="/my" className="text-slate-600 hover:text-indigo-600 transition flex items-center gap-1.5">
                  <Settings className="w-4 h-4" /> 내 글 관리
                </Link>
              </>
            )}
          </nav>

          <div className="flex items-center gap-4 text-sm">
            {user ? (
              <div className="flex items-center gap-3">
                {isMovieAdmin(user) && <Link to="/milo" className="md:hidden text-rose-700" aria-label="마일로 에이전트"><Bot className="w-5 h-5"/></Link>}
                <div className="hidden lg:flex flex-col items-end">
                  <span className="font-semibold text-slate-800 text-xs">{user.email}</span>
                  <span className="text-[10px] text-slate-400">작가 계정</span>
                </div>
                <div className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-700 font-bold border border-indigo-200">
                  {user.email[0].toUpperCase()}
                </div>
                <button 
                  onClick={() => { logout().then(() => navigate('/')); }}
                  className="p-2 rounded-lg text-slate-500 hover:text-red-500 hover:bg-slate-100 transition"
                  title="로그아웃"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <Link 
                to="/login" 
                className="inline-flex items-center gap-1.5 px-4  py-2 rounded-xl bg-indigo-600 text-white font-semibold shadow-md shadow-indigo-100 hover:bg-indigo-700 transition"
              >
                <LogIn className="w-4 h-4" /> 작가 로그인
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        <Routes>
          <Route path="/" element={<WebzineHome />} />
          <Route path="/blog/:id" element={<BlogDetail />} />
          <Route path="/login" element={<Login />} />
          <Route path="/studio" element={<Studio />} />
          <Route path="/my" element={<MyPosts />} />
          <Route path="/milo" element={<MovieAgent />} />
        </Routes>
      </main>

      {/* Footer */}
      <footer className="bg-slate-900 text-slate-400 border-t border-slate-800 py-12">
        <div className="max-w-6xl mx-auto px-4 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white font-bold text-xs">
              <Film className="w-5 h-5" />
            </div>
            <span className="text-white font-bold text-sm tracking-wide">moviedown</span>
          </div>
          <div className="flex flex-wrap justify-center gap-8 text-xs font-medium">
            <Link reloadDocument to="/" className="hover:text-white transition">웹진</Link>
            <a href="/robots.txt" className="hover:text-white transition">robots.txt</a>
            <a href="/sitemap.xml" className="hover:text-white transition">sitemap.xml</a>
          </div>
          <p className="text-xs text-slate-500 font-normal">
            &copy; 2026 moviedown. All rights reserved. 드라마 · 영화 · 예능, 글로벌 엔터테인먼트 웹진
          </p>
        </div>
      </footer>
    </div>
  );
}

// --- COMPONENT: WEBZINE HOME ---
function WebzineHome() {
  const {showToast}=useToast();
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  const activeTheme = archiveTheme(searchParams.get('theme')) || '';
  const requestedPage = archivePage(searchParams.get('page'));
  const currentPage = requestedPage || 1;

  const themes = ARCHIVE_THEMES;

  useEffect(() => {
    setLoading(true);
    let url = '/api/hub/posts';
    if (activeTheme && activeTheme !== '전체') {
      url += `?theme=${encodeURIComponent(activeTheme)}`;
    }

    safeApiCall(url)
      .then(data => {
        if (data.posts) setPosts(data.posts);
      })
      .catch((err:any) => showToast(err.message||'보관함 조회 실패','error'))
      .finally(() => setLoading(false));
  }, [activeTheme]);
  useEffect(()=>{const refresh=()=>{const q=activeTheme&&activeTheme!=='전체'?'?theme='+encodeURIComponent(activeTheme):'';safeApiCall('/api/hub/posts'+q).then(d=>{if(d.posts)setPosts(d.posts);}).catch(()=>{});};window.addEventListener('movie-published',refresh);return()=>window.removeEventListener('movie-published',refresh);},[activeTheme]);

  const filteredPosts = posts.filter(post => {
    const titleMatch = post.title.toLowerCase().includes(searchQuery.toLowerCase());
    const descMatch = post.description.toLowerCase().includes(searchQuery.toLowerCase());
    return titleMatch || descMatch;
  });

  const totalPages=Math.max(1,Math.ceil(filteredPosts.length/ARCHIVE_PAGE_SIZE));
  const displayedPosts=searchQuery.trim()?filteredPosts:filteredPosts.slice((currentPage-1)*ARCHIVE_PAGE_SIZE,currentPage*ARCHIVE_PAGE_SIZE);
  const invalidPage=!requestedPage||!archiveTheme(searchParams.get('theme'))||(!searchQuery.trim()&&currentPage>totalPages);
  return (
    <div className="max-w-6xl mx-auto px-4 py-10">
      {/* Hero */}
      <div className="bg-gradient-to-br from-[#141018] via-[#201521] to-[#721a35] rounded-3xl p-8 md:p-12 text-white mb-10 shadow-lg relative overflow-hidden">
        <div className="relative z-10 max-w-2xl">
          <span className="px-3 py-1 bg-rose-500/20 text-rose-200 rounded-full text-xs font-semibold tracking-wider uppercase mb-4 inline-block border border-indigo-500/30">
            MOVIEDOWN  /  ENTERTAINMENT
          </span>
          <h1 className="text-3xl md:text-4xl font-black tracking-tight mb-4 leading-tight">
            지금, 가장 뜨거운 이야기.<br />
            <span className="text-rose-300">스크린 너머의 세계.</span>
          </h1>
          <p className="text-slate-300 text-sm md:text-base leading-relaxed mb-6 font-normal">
            최신 드라마, 영화, 예능 소식부터 작품 이야기와 라이프스타일까지. 한국과 세계를 잇는 엔터테인먼트 웹진.
          </p>
        </div>
        <Film aria-hidden="true" className="absolute right-8 top-1/2 -translate-y-1/2 rotate-12 w-64 h-64 text-rose-300/15 pointer-events-none hidden md:block"/>
      </div>

      {/* Theme Filters & Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-8 bg-white p-4 rounded-2xl border border-slate-200">
        <div className="flex flex-wrap gap-2">
          {themes.map(t => {
            const isSelected = activeTheme === t || (t === '전체' && !activeTheme);
            return (
              <a
                key={t}
                href={archivePath(t)}
                aria-current={isSelected?'page':undefined}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition duration-200 ${
                  isSelected
                    ? 'bg-rose-700 text-white shadow-md shadow-rose-100'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {t}
              </a>
            );
          })}
        </div>

        {/* Search */}
        <div className="relative max-w-xs w-full">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="글 제목 또는 소개 검색..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-xl text-xs focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          />
        </div>
      </div>

      {/* Loading & Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map(i => (
            <div key={i} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 animate-pulse">
              <div className="w-1/3 h-5 bg-slate-200 rounded-lg"></div>
              <div className="w-full h-24 bg-slate-100 rounded-xl"></div>
              <div className="space-y-2">
                <div className="w-full h-4 bg-slate-200 rounded-md"></div>
                <div className="w-2/3 h-4 bg-slate-200 rounded-md"></div>
              </div>
            </div>
          ))}
        </div>
      ) : invalidPage || displayedPosts.length === 0 ? (
        <div className="text-center py-20 bg-white rounded-2xl border border-slate-200 p-8">
          <AlertCircle className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <h3 className="text-slate-800 font-bold text-base">발행된 글이 존재하지 않습니다.</h3>
          <p className="text-slate-400 text-xs mt-1">테마를 변경하거나 다른 검색어로 다시 검색해 보세요.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {displayedPosts.map(post => {
            const bodyObj = JSON.parse(post.content || '{}') as PostContent;
            // Get cover image if exists
            const coverImageId = bodyObj.sections?.find(s => s.imageId)?.imageId || post.coverImageId;
            const imageCaption=post.coverImageCaption||bodyObj.sections?.find(s=>s.imageId)?.caption||'';
            return (
              <article 
                key={post.id} 
                className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs hover:shadow-md hover:border-slate-300 transition-all duration-300 flex flex-col"
              >
                {coverImageId ? (
                  <div className="h-44 w-full overflow-hidden bg-slate-100 relative">
                    <img 
                      src={`/api/hub/${encodeURIComponent(coverImageId)}`} 
                      alt={post.title} 
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                      loading="lazy"
                    />
                    {imageCaption.startsWith('자료 이미지')&&<span className="absolute bottom-2 right-2 bg-black/65 text-white text-[10px] rounded-md px-2 py-1">자료 이미지</span>}
                    <div className="absolute top-3 left-3 px-2.5 py-1 bg-white/90 backdrop-blur-xs rounded-full text-[10px] font-bold text-indigo-600 shadow-sm border border-indigo-500/10">
                      {canonicalTheme(post.theme)}
                    </div>
                  </div>
                ) : (
                  <div className="h-44 w-full bg-gradient-to-br from-[#1f1726] via-[#492239] to-[#9b2342] flex items-center justify-center relative border-b border-slate-100">
                    <Film className="w-14 h-14 text-rose-200/70" />
                    <div className="absolute top-3 left-3 px-2.5 py-1 bg-white rounded-full text-[10px] font-bold text-slate-600 shadow-xs border border-slate-200">
                      {post.theme}
                    </div>
                  </div>
                )}
                
                <div className="p-5 flex-1 flex flex-col justify-between">
                  <div className="space-y-2.5">
                    <span className="text-[10px] font-semibold text-rose-700">{post.theme==='엔터' ? bodyObj.tags?.[0] || '엔터' : canonicalTheme(post.theme)}</span>
                    <h2 className="text-base font-bold text-slate-900 leading-snug line-clamp-2 hover:text-indigo-600">
                      <Link reloadDocument to={`/blog/${post.id}`}>{post.title}</Link>
                    </h2>
                    <p className="text-xs text-slate-500 line-clamp-3 leading-relaxed">
                      {post.description || bodyObj.description}
                    </p>
                  </div>

                  <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between">
                    <span className="text-[10px] text-slate-400 font-medium">
                      {new Date(post.published || post.created).toLocaleDateString()}
                    </span>
                    <Link reloadDocument
                      to={`/blog/${post.id}`} 
                      className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-700 hover:underline"
                    >
                      상세 보기 <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {!loading&&!invalidPage&&!searchQuery.trim()&&totalPages>1&&<nav aria-label="페이지" className="flex justify-center items-center gap-5 mt-8 text-sm">
        {currentPage>1&&<a href={archivePath(activeTheme||'전체',currentPage-1)} className="font-bold text-rose-700">이전</a>}
        <span>{currentPage} / {totalPages}</span>
        {currentPage<totalPages&&<a href={archivePath(activeTheme||'전체',currentPage+1)} className="font-bold text-rose-700">다음</a>}
      </nav>}
    </div>
  );
}

// --- COMPONENT: BLOG DETAIL ---
function isMovieAdmin(user:UserSession|null){return user?.email?.toLowerCase()==='cyber924@naver.com';}
const movieDay=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const isAutoEnabled=()=>localStorage.getItem('movie-auto-enabled')!=='false';
let movieRunning:Promise<any>|null=null;
function runMovie(){
 if(!movieRunning){movieRunning=safeApiCall('/api/action/milo/run',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});movieRunning.finally(()=>{movieRunning=null;window.dispatchEvent(new Event('movie-published'));}).catch(()=>{});}
 return movieRunning;
}
function useMovieAutopublish(user:UserSession|null){
 useEffect(()=>{
  if(!isMovieAdmin(user))return;
  let active=true,working=false;
  const tick=async()=>{
   if(!active||working||document.visibilityState==='hidden')return;
   working=true;
   try{const due=await safeApiCall('/api/action/milo/due',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});if(due.published)window.dispatchEvent(new Event('movie-published'));}
   catch{/* Retry during the next signed-in visit. */}finally{working=false;}
   if(!active||!isAutoEnabled())return;
   const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',hour:'2-digit',hourCycle:'h23'}).format(new Date()));
   if(hour<8)return;
   const key='movie-auto-attempt:'+movieDay();
   if(Date.now()-Number(localStorage.getItem(key)||0)<30*60*1000)return;
   working=true;localStorage.setItem(key,String(Date.now()));
   try{const s=await safeApiCall('/api/action/milo/status');if(active&&s.published<5&&isAutoEnabled())await runMovie();}
   catch{}finally{working=false;}
  };
  void tick();const interval=window.setInterval(tick,60000);window.addEventListener('movie-auto-setting',tick);document.addEventListener('visibilitychange',tick);
  return()=>{active=false;window.clearInterval(interval);window.removeEventListener('movie-auto-setting',tick);document.removeEventListener('visibilitychange',tick);};
 },[user?.uid,user?.email]);
}
function MovieAgent(){
 const {user,loading}=useAuth();const {showToast}=useToast();
 const [enabled,setEnabled]=useState(isAutoEnabled),[status,setStatus]=useState<any>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const refresh=async()=>{try{setStatus(await safeApiCall('/api/action/milo/status'));setError('');}catch(e:any){setError(e.message);}};
 useEffect(()=>{if(!isMovieAdmin(user))return;void refresh();window.addEventListener('movie-published',refresh);return()=>window.removeEventListener('movie-published',refresh);},[user?.uid]);
 const publish=async()=>{setBusy(true);setError('');try{const s=await runMovie();setStatus(s);showToast('오늘 발행 '+s.published+'/5건 확인','success');}catch(e:any){setError(e.message);showToast(e.message,'error');}finally{setBusy(false);}};
 if(loading)return <div className="p-12 text-center text-sm">계정 확인 중…</div>;
 if(!isMovieAdmin(user))return <div className="p-12 text-center"><h1 className="font-bold text-xl">관리자 전용</h1><Link to="/login" className="text-rose-700 text-sm">로그인</Link></div>;
 return <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-6">
  <header className="flex flex-wrap justify-between gap-4 items-start"><div><div className="flex gap-2 items-center text-rose-700 text-xs font-bold"><Bot className="w-4 h-4"/> MILO OPERATIONS</div><h1 className="text-2xl font-black mt-2">마일로 운영 에이전트</h1><p className="text-sm text-slate-500 mt-2">매일 오전 8시(한국 시간) 엔터 콘텐츠 5건 · 드라마, 영화, 예능</p></div><button onClick={refresh} className="bg-white border rounded-xl px-4 py-2 text-sm font-medium flex items-center gap-2"><RefreshCw className="w-4 h-4"/> 새로고침</button></header>
  <div className="rounded-xl border border-amber-200 bg-amber-50 text-amber-900 p-4 text-sm">관리자 로그인 및 사이트 접속 상태에서만 자동 발행됩니다. 출처가 확인되지 않은 뉴스는 발행하지 않습니다.</div>
  <div className="grid grid-cols-2 md:grid-cols-3 gap-3">{[['오늘 발행',status?status.published+'/5':'—'],['전체 엔터 발행',status?.total??'—'],['자동 발행',enabled?'활성':'중지']].map(([label,value])=><section key={label} className="rounded-2xl border bg-white p-5"><div className="text-xs text-slate-500">{label}</div><div className="text-2xl font-extrabold mt-2">{value}</div></section>)}</div>
  <section className="bg-white p-5 md:p-6 border rounded-2xl space-y-4">
   <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-bold flex items-center gap-2"><Clock className="w-4 h-4 text-rose-700"/> 일일 자율 운영</h2><p className="text-xs text-slate-500 mt-1">오전 8시 이후 접속 시 누락 건만 발행 · 하루 최대 5건</p></div><div className="flex flex-wrap gap-2"><button onClick={()=>{const next=!enabled;localStorage.setItem('movie-auto-enabled',String(next));setEnabled(next);window.dispatchEvent(new Event('movie-auto-setting'));}} className="rounded-xl px-4 py-2 border text-sm font-bold">{enabled?'자동 발행 중지':'자동 발행 시작'}</button><button disabled={busy} onClick={publish} className="rounded-xl px-4 py-2 bg-[#231522] text-white text-sm font-bold disabled:opacity-50 flex items-center gap-2"><Sparkles className="w-4 h-4"/>{busy?'출처 확인 및 발행 중…':'오늘 5건 발행'}</button></div></div>
   {error&&<p role="alert" className="text-sm bg-rose-50 text-rose-800 rounded-lg p-3">{error}</p>}
   <div className="border-t pt-4"><h3 className="text-sm font-bold mb-2">오늘 발행된 기사</h3>{status?.posts?.length?status.posts.map((p:any)=><Link reloadDocument key={p.id} to={'/blog/'+p.id} className="flex items-center justify-between gap-3 py-3 border-b text-sm hover:text-rose-700">{p.title}<ChevronRight className="w-4 h-4 shrink-0"/></Link>):<p className="text-sm text-slate-500">오늘 발행된 엔터 기사가 없습니다.</p>}</div>
   <div className="flex flex-wrap gap-3 text-sm"><Link to="/my" className="text-rose-700 font-semibold">콘텐츠 수정 · 미발행 관리 →</Link><Link to="/studio" className="text-rose-700 font-semibold">수동 글 작성 →</Link><Link reloadDocument to="/?theme=엔터" className="text-rose-700 font-semibold">공개 웹진 →</Link></div>
  </section>
  <MovieAgentPanel api={safeApiCall} onChanged={()=>window.dispatchEvent(new Event('movie-published'))}/>
 </div>;
}
function BlogDetail() {
 const {id}=useParams();return <MovieDetail key={id} id={id||''}/>;
}
function MovieDetail({id}:{id:string}){
 const {user}=useAuth();
 const [post,setPost]=useState<BlogPost|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [english,setEnglish]=useState<PostContent|null>(null),[lang,setLang]=useState<'ko'|'en'>('ko'),[translating,setTranslating]=useState(false),[translationError,setTranslationError]=useState(''),[showExportModal,setShowExportModal]=useState(false);
 const active=useRef(true);
 useEffect(()=>{active.current=true;let cancelled=false;safeApiCall('/api/hub/posts/'+encodeURIComponent(id)).then(d=>{if(!cancelled)setPost(d.post);}).catch(e=>{if(!cancelled)setError(e.message);}).finally(()=>{if(!cancelled)setLoading(false);});return()=>{cancelled=true;active.current=false;};},[id,user?.uid]);
 const chooseEnglish=async()=>{
  if(english){setLang('en');return;}if(translating||!post)return;setTranslating(true);setTranslationError('');
  try{
   let data=await safeApiCall('/api/hub/posts/'+encodeURIComponent(id)+'/english');
   if(!data.translation){
    if(!isMovieAdmin(user)||user?.uid!==post.owner)throw new Error('English version is not available yet. 관리자 번역 저장 후 영어로 읽을 수 있습니다.');
    data=await safeApiCall('/api/action/translate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:post.id})});
   }
   if(!data.translation)throw new Error('영어 번역을 불러올 수 없습니다.');
   if(active.current){setEnglish(data.translation);setLang('en');}
  }catch(e:any){if(active.current)setTranslationError(e.message);}
  finally{if(active.current)setTranslating(false);}
 };
 if(loading)return <div className="max-w-5xl mx-auto px-4 py-12 animate-pulse space-y-4"><div className="h-56 bg-slate-200 rounded-2xl"/><div className="h-20 bg-slate-100 rounded-2xl"/></div>;
 if(!post||error)return <div className="max-w-xl mx-auto px-4 py-20 text-center"><AlertCircle className="w-10 h-10 text-rose-500 mx-auto mb-4"/><h1 className="font-bold text-xl">글 조회 실패</h1><p className="text-sm text-slate-500 mt-2">{error}</p><Link reloadDocument to="/" className="inline-flex mt-5 text-rose-700">웹진으로 돌아가기</Link></div>;
 const kr:PostContent=JSON.parse(post.content||'{}'),en=lang==='en'?english:null,body=en||kr,owner=user?.uid===post.owner,cover=kr.sections?.find(s=>s.imageId)?.imageId||post.coverImageId,coverCaption=post.coverImageCaption||kr.sections?.find(s=>s.imageId)?.caption||'';
 const title=en?.title||post.title,description=en?.description||post.description;
 const label=lang==='en'?'Entertainment':'엔터테인먼트';
 return <div className="bg-[#f7f6f8] min-h-screen" lang={lang}>
  <div className="max-w-6xl mx-auto px-4 pt-5 pb-3 flex items-center justify-between gap-2">
   <Link reloadDocument to="/" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600"><ArrowLeft className="w-4 h-4"/>{lang==='en'?'All stories':'전체 기사'}</Link>
   <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl text-xs font-bold"><Globe className="w-4 h-4 ml-2 text-slate-500"/><button aria-pressed={lang==='ko'} onClick={()=>{setLang('ko');setTranslationError('');}} className={'px-3 py-2 rounded-lg '+(lang==='ko'?'bg-[#231522] text-white':'text-slate-600')}>한국어</button><button aria-pressed={lang==='en'} disabled={translating} onClick={chooseEnglish} className={'px-3 py-2 rounded-lg '+(lang==='en'?'bg-[#231522] text-white':'text-slate-600')}>{translating?'Translating…':'English'}</button></div>
  </div>
  {translationError&&<p role="status" className="max-w-6xl mx-auto px-5 pb-3 text-sm text-rose-800">{translationError}</p>}
  <header className="bg-[#19121f] text-white overflow-hidden">
   <div className={'max-w-6xl mx-auto px-5 md:px-8 py-10 md:py-16 grid gap-8 items-center '+(cover?'md:grid-cols-[1.15fr_0.85fr]':'')}>
    <div><div className="flex gap-2 text-rose-300 text-xs font-semibold uppercase tracking-wider mb-5"><Film className="w-4 h-4"/> {post.theme==='엔터'?label:lang==='en'?'Life & Culture':post.theme} {body.tags?.[0]&&' / '+body.tags[0]}</div><h1 className="font-black text-[clamp(1.7rem,4vw,2.65rem)] leading-[1.3] tracking-tight">{title}</h1><p className="text-slate-300 text-sm md:text-base leading-relaxed mt-4">{description}</p><div className="mt-6 flex flex-wrap items-center gap-3 text-xs text-slate-300"><span>moviedown</span><span>·</span><time dateTime={post.published||post.created}>{new Date(post.published||post.created).toLocaleDateString(lang==='en'?'en-US':'ko-KR',{timeZone:'Asia/Seoul'})}</time>{en&&<span>· AI translation</span>}</div></div>
    {cover&&<figure className="relative aspect-[16/10] bg-white/5 rounded-2xl overflow-hidden"><img src={'/api/hub/'+encodeURIComponent(cover)} alt={coverCaption.startsWith('자료 이미지')?coverCaption:title} className="w-full h-full object-cover" fetchPriority="high"/>{coverCaption.startsWith('자료 이미지')&&<figcaption className="absolute bottom-2 right-2 bg-black/65 text-white text-xs rounded-lg px-3 py-1.5">{lang==='en'?'Illustrative image · ImageHub':coverCaption}</figcaption>}</figure>}
   </div>
  </header>
  {owner&&<div className="max-w-6xl mx-auto px-4 py-3 flex justify-end gap-3 text-xs"><button onClick={()=>setShowExportModal(true)} className="flex gap-1.5 items-center font-bold text-emerald-700"><Share2 className="w-4 h-4"/> 블로그 내보내기</button><Link to="/my" className="font-bold text-rose-700">내 글 관리</Link></div>}
  <div className="max-w-6xl mx-auto grid lg:grid-cols-[minmax(0,1fr)_260px] gap-6 px-4 py-8 md:py-12">
   <article data-milo-smart-article="" className="bg-white rounded-2xl border border-slate-200 px-5 py-7 sm:px-10 sm:py-10 min-w-0">
    {body.intro&&<p className="text-[16px] md:text-[18px] leading-[1.9] font-medium text-slate-700 border-l-4 border-rose-600 pl-4 mb-7">{body.intro}</p>}
    {(body.sections||[]).map((s,i)=><section key={i} id={'section-'+i} className="scroll-mt-24 mb-10"><h2 className="text-xl font-extrabold text-[#231522] leading-snug border-b border-slate-100 pb-3 mb-4">{s.heading}</h2>{s.imageId&&<figure className="mb-5"><img src={'/api/hub/'+encodeURIComponent(s.imageId)} alt={s.caption||s.heading} className="w-full max-h-[420px] aspect-[16/10] object-cover rounded-xl" loading="lazy" decoding="async"/>{s.caption&&<figcaption className="text-center text-xs text-slate-500 mt-2">{s.caption}</figcaption>}</figure>}{s.paragraphs.map((p,j)=><p key={j} className="text-[15px] md:text-[16px] leading-[1.95] text-slate-700 mb-4 whitespace-pre-wrap break-words">{p}</p>)}</section>)}
    {body.summary&&<section className="bg-[#faf6f7] p-5 sm:p-6 rounded-xl border border-rose-100"><h2 className="text-base text-rose-800 font-bold mb-3">{lang==='en'?'Editor’s note':'에디터 노트'}</h2><p className="text-sm leading-relaxed text-slate-700">{body.summary}</p></section>}
    {!!kr.sources?.length&&<section data-milo-smart-ignore="" className="mt-8 border-t pt-5"><h2 className="text-sm font-bold mb-2">{lang==='en'?'Sources':'참고 출처'}</h2><ul className="space-y-2">{kr.sources.filter(s=>typeof s.url==='string'&&s.url.startsWith('https://')).map((source,i)=><li key={i}><a href={source.url} target="_blank" rel="noopener noreferrer" className="text-sm text-rose-800 hover:underline inline-flex items-center gap-1">{source.title||source.url}<ExternalLink className="w-3.5 h-3.5"/></a></li>)}</ul></section>}
    <div className="mt-6 flex flex-wrap gap-2">{body.tags?.map((tag,i)=><span key={i} className="text-xs bg-slate-100 text-slate-600 rounded-full px-3 py-1">#{tag.replace(/^#/,'')}</span>)}</div>
    {owner&&<button onClick={()=>setShowExportModal(true)} className="mt-6 inline-flex gap-2 items-center text-sm font-bold text-emerald-700"><Copy className="w-4 h-4"/> 블로그 서식 내보내기</button>}
   </article>
   <aside className="min-w-0 order-first lg:order-none"><div className="lg:sticky lg:top-24 space-y-4"><div className="bg-white border border-slate-200 rounded-2xl p-5"><h2 className="font-bold text-sm mb-4">{lang==='en'?'In this story':'이 기사에서'}</h2><nav className="flex flex-col gap-3">{body.sections?.map((s,i)=><a key={i} href={'#section-'+i} className="flex items-start gap-2 text-xs leading-relaxed text-slate-600 hover:text-rose-700"><span className="text-rose-700 font-bold">{String(i+1).padStart(2,'0')}</span>{s.heading}</a>)}</nav><Link reloadDocument to={archivePath(archiveTheme(post.theme)||'전체')} className="mt-6 inline-flex text-xs font-bold text-rose-800">{lang==='en'?'More stories':post.theme+' 더 보기'} <ChevronRight className="w-4 h-4"/></Link></div>{post.status==='published'&&<MiloAdSlot slot="jSqPPFOXz8ZB2iiSSi3m" contentId={String(post.id)} placement="sidebar"/>}</div></aside>
  </div>
  <BlogExportModal post={post} isOpen={showExportModal} onClose={()=>setShowExportModal(false)}/>
 </div>;
}

// --- COMPONENT: LOGIN ---
function Login() {
  const { login, register, demoLogin, user } = useAuth();
  const navigate = useNavigate();
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) {
      navigate('/studio');
    }
  }, [user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      return setError('이메일과 비밀번호를 모두 입력해 주세요.');
    }
    if (password.length < 6) {
      return setError('비밀번호는 최소 6자리 이상 입력해 주세요.');
    }
    setSubmitting(true);
    setError('');
    try {
      if (isRegister) {
        await register(email, password);
      } else {
        await login(email, password);
      }
      navigate('/studio');
    } catch (err: any) {
      const messages: Record<string, string> = {'auth/invalid-credential':'이메일 또는 비밀번호가 올바르지 않습니다. 기존 이미지허브 계정을 확인하세요.','auth/email-already-in-use':'이미 가입된 이메일입니다. 로그인으로 전환하세요.','auth/invalid-email':'이메일 주소 형식을 확인하세요.','auth/too-many-requests':'로그인 시도가 많습니다. 잠시 후 다시 시도하세요.','auth/network-request-failed':'Firebase 인증 서버에 연결하지 못했습니다. 인터넷 연결을 확인하세요.'};
      setError(messages[err.code] || err.message || '인증 처리에 실패했습니다.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async () => {
    setSubmitting(true);
    setError('');
    try {
      await demoLogin();
      navigate('/studio');
    } catch (err: any) {
      setError(err.message || '체험 로그인 실패');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-20">
      <div className="bg-white rounded-3xl border border-slate-200 p-8 shadow-sm space-y-6">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 bg-indigo-100 rounded-2xl flex items-center justify-center text-indigo-600 font-black text-xl mx-auto">
            <Film className="w-5 h-5" />
          </div>
          <h1 className="text-xl font-bold text-slate-950">
            {isRegister ? 'moviedown 작가 가입' : 'moviedown 작가 로그인'}
          </h1>
          <p className="text-xs text-slate-400">
            {isRegister ? '새로운 스토리 에디터 작가로 합류하세요' : '에디터 계정으로 연동하고 감성 글을 발행해 보세요'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-600 block">이메일 주소</label>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="writer@hubstudio.com"
              className="w-full px-4 py-3 border border-slate-200 rounded-xl text-xs focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              required
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-600 block">비밀번호</label>
            <input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="•••••••• (6자리 이상)"
              className="w-full px-4 py-3 border border-slate-200 rounded-xl text-xs focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              required
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 bg-indigo-600 text-white rounded-xl text-xs font-extrabold shadow-md shadow-indigo-100 hover:bg-indigo-700 transition flex items-center justify-center gap-2 disabled:bg-indigo-400 cursor-pointer"
          >
            {submitting ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : isRegister ? (
              '계정 만들기 및 로그인'
            ) : (
              '작가 로그인'
            )}
          </button>
        </form>

        <div className="text-center pt-2 space-y-2">
          <button
            onClick={() => { setIsRegister(!isRegister); setError(''); }}
            className="text-xs text-indigo-600 hover:underline font-semibold cursor-pointer"
          >
            {isRegister ? '이미 계정이 있으신가요? 로그인' : '에디터 계정이 없으신가요? 가입하기'}
          </button>
          <p className="text-[11px] text-slate-400">
            * 기존 이미지허브 계정으로 로그인하세요. 처음 이용하시면 가입하기를 선택하세요.
          </p>
        </div>
      </div>
    </div>
  );
}

const GALLERY_THEMES=['전체','엔터','여행·맛집','카페','생활','제품','파크골프'];
function GalleryPagination({count,page,onChange}:{count:number;page:number;onChange:(page:number)=>void}){
 const total=Math.max(1,Math.ceil(count/PAGE_SIZE));const current=Math.max(1,Math.min(total,page));
 const nums=Array.from(new Set([1,...Array.from({length:5},(_,i)=>current+i-2).filter(n=>n>=1&&n<=total),total])).sort((x,y)=>x-y);
 return <div className="flex flex-col items-center gap-3 border-t border-slate-100 pt-4" aria-label="이미지 페이지">
  <p className="text-xs text-slate-500">총 {count}개 · 페이지 {current}/{total} · 20개씩 보기</p>
  <nav className="flex flex-wrap items-center justify-center gap-1.5" aria-label="갤러리 페이지 이동">
   <button type="button" disabled={current===1} onClick={()=>onChange(current-1)} className="px-2.5 py-2 border rounded-lg text-xs font-bold disabled:opacity-40">이전</button>
   {nums.map((n,i)=><span key={n} className="flex items-center gap-1.5">{i>0&&nums[i-1]<n-1&&<span className="text-xs text-slate-400">…</span>}<button type="button" aria-label={n+'페이지'} aria-current={n===current?'page':undefined} onClick={()=>onChange(n)} className={'h-8 min-w-8 px-2 rounded-lg text-xs font-bold border '+(n===current?'bg-indigo-600 border-indigo-600 text-white':'bg-white text-slate-600 border-slate-200')}>{n}</button></span>)}
   <button type="button" disabled={current===total} onClick={()=>onChange(current+1)} className="px-2.5 py-2 border rounded-lg text-xs font-bold disabled:opacity-40">다음</button>
  </nav>
 </div>;
}
function ImageHubPicker({initialTheme,currentId,onSelect,onClose}:{initialTheme:string;currentId?:string;onSelect:(image:GalleryImage)=>void;onClose:()=>void}){
 const [images,setImages]=useState<GalleryImage[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[theme,setTheme]=useState(GALLERY_THEMES.includes(canonicalTheme(initialTheme))?canonicalTheme(initialTheme):'전체'),[query,setQuery]=useState(''),[page,setPage]=useState(1),[updated,setUpdated]=useState('');
 const live=useRef(true);
 const refresh=async()=>{setLoading(true);setError('');try{const d=await safeApiCall('/api/hub/gallery-images',{cache:'no-store'});if(live.current){setImages(Array.isArray(d.images)?d.images:[]);setPage(1);setUpdated(d.updatedAt||new Date().toISOString());}}catch(e:any){if(live.current)setError(e.message||'ImageHub에 연결할 수 없습니다.');}finally{if(live.current)setLoading(false);}};
 useEffect(()=>{live.current=true;void refresh();const close=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose();};window.addEventListener('keydown',close);return()=>{live.current=false;window.removeEventListener('keydown',close);};},[]);
 const filtered=images.filter(i=>imageMatchesTheme(i,theme)&&imageMatchesSearch(i,query));const paged=paginate(filtered,page);
 return <div className="fixed inset-0 z-[60] bg-slate-950/55 p-3 sm:p-6 flex items-center justify-center" onClick={onClose}>
  <section role="dialog" aria-modal="true" aria-label="이미지 허브에서 사진 선택" className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[93dvh] overflow-y-auto p-4 sm:p-6 space-y-4" onClick={e=>e.stopPropagation()}>
   <header className="flex flex-wrap justify-between items-start gap-3"><div><h2 className="text-lg font-black">이미지 허브에서 사진 선택</h2><p className="text-xs text-slate-500 mt-1">공개 이미지 · 최신 저장일순 · 사진 클릭 시 선택</p></div><div className="flex gap-2"><button type="button" disabled={loading} onClick={refresh} className="inline-flex items-center gap-2 text-xs border rounded-xl px-3 py-2 font-bold disabled:opacity-50"><RefreshCw className={'w-4 h-4 '+(loading?'animate-spin':'')}/> 새로고침</button><button type="button" onClick={onClose} aria-label="이미지 선택 닫기" className="p-2 border rounded-xl"><X className="w-4 h-4"/></button></div></header>
   <div className="flex flex-wrap items-center gap-2">{GALLERY_THEMES.map(t=><button key={t} type="button" onClick={()=>{setTheme(t);setPage(1);}} className={'px-3 py-1.5 rounded-full text-xs font-bold border '+(t===theme?'bg-indigo-600 text-white border-indigo-600':'bg-white text-slate-600')}>{t}</button>)}</div>
   <div className="flex items-center gap-2"><Search className="w-4 h-4 text-slate-400 shrink-0"/><input autoFocus value={query} onChange={e=>{setQuery(e.target.value);setPage(1);}} placeholder="제목, 장소, 태그 검색" className="flex-1 min-w-0 px-3 py-2 border rounded-xl text-sm"/>{updated&&<span className="hidden sm:block text-[11px] text-slate-500">갱신 {new Date(updated).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul'})}</span>}</div>
   {error&&<p role="alert" className="p-3 text-sm text-rose-700 bg-rose-50 rounded-lg">{error}</p>}
   {loading?<div className="py-20 text-sm text-center text-slate-500">이미지허브 최신 이미지 불러오는 중…</div>:filtered.length?<div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">{paged.items.map(img=><button type="button" key={img.id} onClick={()=>onSelect(img)} className={'text-left border rounded-xl overflow-hidden bg-white hover:border-indigo-500 transition '+(currentId===img.id?'ring-2 ring-indigo-500 border-indigo-500':'border-slate-200')}><img src={img.previewUrl} alt={img.title} className="w-full aspect-[16/10] object-cover bg-slate-100" loading="lazy"/><div className="p-2.5"><p className="text-xs font-bold line-clamp-2">{img.title}</p><p className="text-[10px] text-slate-500 mt-1">{currentId===img.id?'현재 적용 이미지':img.createdAt?new Date(img.createdAt).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'}):'ImageHub'}</p></div></button>)}</div>:<p className="py-16 text-center text-sm text-slate-500">조건에 맞는 이미지가 없습니다. 전체 또는 다른 테마를 선택하세요.</p>}
   {!loading&&<GalleryPagination count={filtered.length} page={paged.current} onChange={setPage}/>}
  </section>
 </div>;
}

// --- COMPONENT: STUDIO (AI WRITING WITH GALLERY SELECTION) ---
function Studio() {
  const { user,loading:authLoading } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  // Steps: 1: Theme & Image Selection (2~5), 2: AI Recommendations, 3: ID issue & Generating, 4: Done Preview
  const [step, setStep] = useState(1);
  const [selectedTheme, setSelectedTheme] = useState('전체');
  const [galleryImages, setGalleryImages] = useState<GalleryImage[]>([]);
  const [galleryLoading, setGalleryLoading] = useState(true);
  const [galleryPage,setGalleryPage]=useState(1);
  const [galleryUpdated,setGalleryUpdated]=useState('');
  const [imageSearch, setImageSearch] = useState('');

  // Selected images (2 to 5 images in custom storytelling order)
  const [selectedImages, setSelectedImages] = useState<GalleryImage[]>([]);
  const [activeHintId, setActiveHintId] = useState<string | null>(null);

  const [recommendations, setRecommendations] = useState<string[]>([]);
  const [recommending, setRecommending] = useState(false);
  const [selectedTitle, setSelectedTitle] = useState('');

  const [issuedId, setIssuedId] = useState<number | null>(null);
  const [generating, setGenerating] = useState(false);
  const [genStatusText, setGenStatusText] = useState('');
  const [generatedPost, setGeneratedPost] = useState<any>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [exportModalPost, setExportModalPost] = useState<any | null>(null);

  const themes = ['전체', '엔터', '여행·맛집', '카페', '생활', '제품', '파크골프'];

  useEffect(() => {
    if(authLoading)return;
    setGeneratedPost(null);setIssuedId(null);setSelectedImages([]);
    if (!user) {
      setGeneratedPost(null);setIssuedId(null);setSelectedImages([]);
      navigate('/login');
    } else {
      fetchGallery();
    }
  }, [user,authLoading]);

  const fetchGallery = async () => {
    setGalleryLoading(true);
    try {
      const data = await safeApiCall('/api/hub/gallery-images',{cache:'no-store'});
      setGalleryImages(Array.isArray(data.images)?data.images:[]);
      setGalleryPage(1);
      setGalleryUpdated(data.updatedAt||new Date().toISOString());
    } catch (err:any) {
      showToast(err.message||'이미지 허브 조회 실패','error');
    } finally {
      setGalleryLoading(false);
    }
  };

  // Toggle image selection
  const toggleSelectImage = (img: GalleryImage) => {
    const exists = selectedImages.some(i => i.id === img.id);
    if (exists) {
      setSelectedImages(selectedImages.filter(i => i.id !== img.id));
    } else {
      if (selectedImages.length >= 5) {
        showToast('블로그 글에는 최대 5장까지만 선택할 수 있습니다.', 'info');
        return;
      }
      setSelectedImages([...selectedImages, { ...img, userHint: '' }]);
    }
  };

  // Move selected image position in storyline
  const moveImageSequence = (index: number, direction: 'left' | 'right') => {
    const targetIdx = direction === 'left' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= selectedImages.length) return;
    const nextList = [...selectedImages];
    const [moved] = nextList.splice(index, 1);
    nextList.splice(targetIdx, 0, moved);
    setSelectedImages(nextList);
  };

  // Update custom user hint for an image
  const updateImageHint = (id: string, hint: string) => {
    setSelectedImages(selectedImages.map(img => img.id === id ? { ...img, userHint: hint } : img));
  };

  // Filter gallery images by theme and search query
  const filteredGallery=galleryImages.filter(img=>imageMatchesTheme(img,selectedTheme)&&imageMatchesSearch(img,imageSearch));
  const pagedGallery=paginate(filteredGallery,galleryPage);

  // Automatically add 1 related photo and request recommendations
  const autoAddOneMoreAndRecommend = () => {
    const unselected = filteredGallery.find(g => !selectedImages.some(s => s.id === g.id)) ||
                       galleryImages.find(g => !selectedImages.some(s => s.id === g.id));
    if (unselected) {
      const updated = [...selectedImages, { ...unselected, userHint: '' }];
      setSelectedImages(updated);
      showToast(`'${unselected.title}' 사진을 자동 추가하여 사진 감성 분석을 진행합니다!`, 'success');
      executeRecommendationWithImages(updated);
    } else {
      showToast('추가 가능한 사진이 없습니다. 갤러리에서 선택해 주세요.', 'info');
    }
  };

  // Helper: Request AI recommendations with specific images
  const executeRecommendationWithImages = async (imagesToAnalyze: GalleryImage[]) => {
    setRecommending(true);
    setRecommendations([]);
    setStep(2);

    try {
      const data = await safeApiCall('/api/action/recommend-from-images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          theme: selectedTheme === '전체' ? '여행·맛집' : selectedTheme,
          selectedImages: imagesToAnalyze.map((img, idx) => ({
            id: img.id,
            title: img.title,
            destination: img.destination,
            tags: img.tags,
            userHint: img.userHint || '',
            order: idx + 1
          }))
        })
      });
      if (data.recommended && data.recommended.length > 0) {
        setRecommendations(data.recommended);
      } else {
        throw new Error(data.error || '추천 목록을 불러오지 못했습니다.');
      }
    } catch (err: any) {
      console.warn('Recommendation fallback used:', err);
      const p1 = imagesToAnalyze[0]?.destination || imagesToAnalyze[0]?.title || '감성 공간';
      const p2 = imagesToAnalyze[1]?.destination || imagesToAnalyze[1]?.title || '명소';
      setRecommendations([
        `${p1}에서 만난 쉼표, ${selectedTheme} 감성 스팟과 여유로운 산책`,
        `렌즈로 담은 특별한 순간: ${p1}부터 ${p2}까지 이어지는 ${selectedTheme} 여행기`,
        `${imagesToAnalyze[0]?.title}의 숨은 매력: 에디터가 추천하는 ${selectedTheme} 코스`,
        `일상에 영감을 더하는 포근한 ${selectedTheme} 이야기`,
        `발길 닿는 곳마다 인생 사진! ${selectedTheme} 감성 스팟 베스트 가이드`
      ]);
    } finally {
      setRecommending(false);
    }
  };

  // Step 1 -> Step 2: Request AI recommendations based on selected 2~5 images
  const handleRequestRecommendations = () => {
    if (selectedImages.length === 0) {
      showToast('갤러리에서 사진을 2장 이상 선택해 주세요 (최대 5장).', 'info');
      return;
    }
    if (selectedImages.length === 1) {
      autoAddOneMoreAndRecommend();
      return;
    }
    executeRecommendationWithImages(selectedImages);
  };

  // Step 2 -> Step 3: Choose Title
  const handleSelectTitle = (title: string) => {
    setSelectedTitle(title);
    setStep(3);
  };

  // Direct fast-track generation from Step 2
  const handleDirectGenerate = (title: string) => {
    setSelectedTitle(title);
    setStep(3);
    executeContentGeneration(title);
  };

  // Step 3 -> Step 4: Issue ID and Generate Content using the exact selected images
  const executeContentGeneration = async (titleToUse: string) => {
    setGenerating(true);
    setGenStatusText('새 원고를 데이터베이스에 저장하고 있습니다...');

    try {
      // 1. Issue sequence ID
      const initData = await safeApiCall('/api/action/init-post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ theme: selectedTheme === '전체' ? '여행·맛집' : selectedTheme })
      });
      const nextId = initData.id;
      if(!nextId)throw new Error('원고 ID가 발급되지 않았습니다.');
      setIssuedId(nextId);

      // 2. Generate content using the exact selected images in storyline order
      setGenStatusText(`글 번호 #${nextId} 발급 완료! 선정하신 ${selectedImages.length}장의 사진 순서에 맞춰 감성 스토리텔링 글을 집필하고 있습니다...`);

      const genData = await safeApiCall('/api/action/generate-content', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: nextId,
          theme: selectedTheme === '전체' ? '여행·맛집' : selectedTheme,
          title: titleToUse,
          selectedImages: selectedImages.map((img, idx) => ({
            id: img.id,
            title: img.title,
            destination: img.destination,
            tags: img.tags,
            userHint: img.userHint || '',
            order: idx + 1
          }))
        })
      });

      setGeneratedPost(genData.post);
      setStep(4);
      showToast(`글 #${nextId} 작성이 성공적으로 완료되었습니다!`, 'success');
    } catch (err: any) {
      showToast('생성 안내: ' + (err.message || '글 생성에 실패했습니다. 다시 시도해 주세요.'), 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleStartContentGeneration = () => {
    if (!selectedTitle) return;
    executeContentGeneration(selectedTitle);
  };

  // Step 4: Finalize action (Publish or Save Draft)
  const handleFinalizePost = async (publish: boolean) => {
    if (!issuedId) return;
    setGenerating(true);
    try {
      await safeApiCall('/api/action/update-post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: issuedId,
          expectedVersion:generatedPost?.version,
          status: publish ? 'published' : 'draft'
        })
      });

      setSaveSuccess(true);
      showToast(publish ? '웹진에 성공적으로 공개 발행되었습니다!' : '임시 보관함에 안전하게 저장되었습니다.', 'success');
      setTimeout(() => {
        navigate('/my');
      }, 1200);
    } catch (err: any) {
      showToast('저장 실패: ' + err.message, 'error');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 pb-36">
      <div className="bg-white rounded-3xl border border-slate-200 p-6 md:p-8 shadow-xs">
        {/* Stepper Header */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-5 mb-8 text-xs font-bold text-slate-400 overflow-x-auto gap-2">
          <div className={`flex items-center gap-1.5 shrink-0 ${step === 1 ? 'text-indigo-600' : ''}`}>
            <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${step === 1 ? 'bg-indigo-600 text-white' : 'bg-slate-100 border border-slate-200'}`}>1</span>
            <span>테마 & 사진 선택 ({selectedImages.length}/5장)</span>
          </div>
          <ChevronRight className="w-3.5 h-3.5 text-slate-300 shrink-0" />
          <div className={`flex items-center gap-1.5 shrink-0 ${step === 2 ? 'text-indigo-600' : ''}`}>
            <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${step === 2 ? 'bg-indigo-600 text-white' : 'bg-slate-100 border border-slate-200'}`}>2</span>
            <span>사진 감성 분석 & 주제 추천</span>
          </div>
          <ChevronRight className="w-3.5 h-3.5 text-slate-300 shrink-0" />
          <div className={`flex items-center gap-1.5 shrink-0 ${step === 3 ? 'text-indigo-600' : ''}`}>
            <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${step === 3 ? 'bg-indigo-600 text-white' : 'bg-slate-100 border border-slate-200'}`}>3</span>
            <span>ID 발급 & 생성</span>
          </div>
          <ChevronRight className="w-3.5 h-3.5 text-slate-300 shrink-0" />
          <div className={`flex items-center gap-1.5 shrink-0 ${step === 4 ? 'text-indigo-600' : ''}`}>
            <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${step === 4 ? 'bg-indigo-600 text-white' : 'bg-slate-100 border border-slate-200'}`}>4</span>
            <span>완성 및 검수발행</span>
          </div>
        </div>

        {/* STEP 1: Theme & Gallery Image Selection (2~5) */}
        {step === 1 && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
                  <ImageIcon className="w-5 h-5 text-indigo-600" />
                  테마 선택 및 이미지허브 사진 선택 (2~5장)
                </h2>
                <p className="text-xs text-slate-500">
                  원하는 테마를 누르고 갤러리에서 글에 넣을 사진을 <strong>2개 이상 5개 이하</strong>로 골라주세요. AI가 선택된 사진들을 정밀 분석하여 최고의 맞춤 주제를 추천합니다.
                </p>
              </div>

              {selectedImages.length > 0 && (
                <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-indigo-50 border border-indigo-100 rounded-xl text-xs font-bold text-indigo-700 shrink-0">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                  <span>현재 {selectedImages.length}장 선택됨 (최대 5장)</span>
                </div>
              )}
            </div>

            {/* Theme Pills & Search Bar */}
            <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
              {/* Theme Buttons */}
              <div className="flex flex-wrap gap-1.5">
                {themes.map(t => {
                  const isSelected = selectedTheme === t;
                  return (
                    <button
                      key={t}
                      onClick={() => {setSelectedTheme(t);setGalleryPage(1);}}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition duration-200 cursor-pointer ${
                        isSelected
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {t}
                    </button>
                  );
                })}
              </div>

              {/* Search input */}
              <div className="relative max-w-xs w-full">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="사진 제목, 장소, 태그 검색..."
                  value={imageSearch}
                  onChange={(e) => {setImageSearch(e.target.value);setGalleryPage(1);}}
                  className="w-full pl-9 pr-3.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500"><span>공개 이미지 {filteredGallery.length}개 · 최신 저장일순 {galleryUpdated&&' · 최근 갱신 '+new Date(galleryUpdated).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul'})}</span><button type="button" onClick={fetchGallery} disabled={galleryLoading} className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-3 py-2 font-bold text-slate-700 disabled:opacity-50"><RefreshCw className={'w-4 h-4 '+(galleryLoading?'animate-spin':'')}/> 최신 이미지 새로고침</button></div>
            {/* Gallery Grid */}
            {galleryLoading ? (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 py-8">
                {[1, 2, 3, 4, 5, 6, 7, 8].map(i => (
                  <div key={i} className="h-48 bg-slate-100 rounded-2xl animate-pulse"></div>
                ))}
              </div>
            ) : filteredGallery.length === 0 ? (
              <div className="text-center py-16 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
                <AlertCircle className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-xs text-slate-600 font-bold">조건에 맞는 사진이 없습니다.</p>
                <p className="text-[11px] text-slate-400">다른 테마를 선택하거나 검색어를 변경해 보세요.</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                {pagedGallery.items.map(img => {
                  const selectedIndex = selectedImages.findIndex(i => i.id === img.id);
                  const isSelected = selectedIndex >= 0;

                  return (
                    <div
                      key={img.id}
                      role="button" tabIndex={0} aria-pressed={isSelected} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggleSelectImage(img);}}}
                      onClick={() => toggleSelectImage(img)}
                      className={`group relative rounded-2xl overflow-hidden border transition-all duration-200 cursor-pointer flex flex-col bg-white ${
                        isSelected
                          ? 'border-indigo-600 ring-2 ring-indigo-500/30 shadow-md scale-[1.01]'
                          : 'border-slate-200 hover:border-slate-300 hover:shadow-sm'
                      }`}
                    >
                      {/* Thumbnail Container */}
                      <div className="relative h-36 w-full bg-slate-100 overflow-hidden">
                        <img
                          src={img.previewUrl}
                          alt={img.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                          loading="lazy"
                        />
                        {/* Order badge at top right */}
                        <div className="absolute top-2 right-2">
                          {isSelected ? (
                            <span className="w-6 h-6 rounded-full bg-indigo-600 text-white font-black text-[11px] flex items-center justify-center shadow-md">
                              #{selectedIndex + 1}
                            </span>
                          ) : (
                            <span className="w-6 h-6 rounded-full bg-black/40 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                              <Plus className="w-3.5 h-3.5" />
                            </span>
                          )}
                        </div>

                        {/* Ratio tag */}
                        {img.ratio && (
                          <div className="absolute bottom-2 left-2 px-1.5 py-0.5 bg-black/50 text-white rounded text-[9px] font-semibold">
                            {img.ratio}
                          </div>
                        )}
                      </div>

                      {/* Card meta info */}
                      <div className="p-3 flex-1 flex flex-col justify-between space-y-1.5">
                        <div>
                          <h4 className="text-xs font-bold text-slate-900 line-clamp-1 leading-snug">
                            {img.title}
                          </h4>
                          {img.destination && (
                            <p className="text-[10px] text-slate-500 line-clamp-1 mt-0.5">
                              📍 {img.destination}
                            </p>
                          )}
                        </div>

                        {img.tags && img.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-1">
                            {img.tags.slice(0, 2).map((t, tIdx) => (
                              <span key={tIdx} className="text-[9px] px-1.5 py-0.5 bg-slate-100 text-slate-600 rounded">
                                #{t}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {!galleryLoading&&<GalleryPagination count={filteredGallery.length} page={pagedGallery.current} onChange={setGalleryPage}/>}
          </div>
        )}

        {/* STEP 2: AI Recommendations (based on selected images) */}
        {step === 2 && (
          <div className="space-y-6">
            <div className="space-y-1">
              <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-indigo-600" />
                선택하신 {selectedImages.length}장의 사진을 분석한 맞춤 추천 주제
              </h2>
              <p className="text-xs text-slate-500">
                선택하신 사진들의 장소, 소재, 분위기를 바탕으로 도출한 맞춤형 블로그 글 제목 5선입니다. 원하는 주제를 선택하면 즉시 고유 글 번호 발급 및 감성 본문 생성이 진행됩니다.
              </p>
            </div>

            {/* Selected Images Tray Preview */}
            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200">
              <span className="text-[10px] font-bold text-slate-400 block mb-2 uppercase">선택된 사진 스토리라인 ({selectedImages.length}장)</span>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                {selectedImages.map((img, idx) => (
                  <div key={img.id} className="relative rounded-xl overflow-hidden border border-slate-200 bg-white">
                    <img src={img.previewUrl} alt={img.title} className="w-full h-20 object-cover" />
                    <span className="absolute top-1.5 left-1.5 w-5 h-5 rounded-full bg-indigo-600 text-white font-black text-[10px] flex items-center justify-center">
                      #{idx + 1}
                    </span>
                    <div className="p-1.5 text-[10px] font-bold text-slate-700 truncate">
                      {img.title}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Recommendations List */}
            {recommending ? (
              <div className="space-y-4 py-12 text-center bg-slate-50 rounded-2xl border border-slate-200">
                <div className="w-12 h-12 rounded-full border-4 border-indigo-100 border-t-indigo-600 animate-spin mx-auto"></div>
                <div className="space-y-1">
                  <p className="text-sm font-bold text-slate-800">선택하신 사진들의 메타정보와 장소를 분석 중입니다...</p>
                  <p className="text-xs text-slate-400">사진의 분위기와 완벽히 어울리는 감성적인 주제 5개를 추출하고 있습니다.</p>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {recommendations.map((title, idx) => (
                  <div
                    key={idx}
                    className="p-4.5 rounded-2xl border border-slate-200 hover:border-indigo-600 hover:bg-indigo-50/20 transition-all duration-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs group bg-white"
                  >
                    <div className="flex items-center gap-3 flex-1">
                      <span className="w-7 h-7 rounded-full bg-indigo-50 text-indigo-700 group-hover:bg-indigo-600 group-hover:text-white transition flex items-center justify-center text-xs font-black shrink-0">
                        #{idx + 1}
                      </span>
                      <span className="text-xs font-bold text-slate-900 leading-snug">{title}</span>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                      <button
                        onClick={() => handleSelectTitle(title)}
                        className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:text-indigo-600 hover:bg-slate-100 rounded-xl transition cursor-pointer"
                      >
                        세부 확인
                      </button>
                      <button
                        onClick={() => handleDirectGenerate(title)}
                        className="px-4.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        이 주제로 바로 생성
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-6 border-t border-slate-100 flex items-center justify-between">
              <button
                onClick={() => setStep(1)}
                className="px-5 py-2.5 bg-slate-100 text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-200 transition cursor-pointer"
              >
                ← 사진 다시 선택하기
              </button>

              <button
                onClick={() => executeRecommendationWithImages(selectedImages)}
                disabled={recommending}
                className="px-5 py-2.5 bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-600 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${recommending ? 'animate-spin' : ''}`} />
                다른 주제 5개 다시 추천받기
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: Confirm Title & ID Issue & Content Generation */}
        {step === 3 && (
          <div className="space-y-6">
            {!generating ? (
              <div className="space-y-6">
                <div className="p-6 bg-indigo-50 rounded-2xl border border-indigo-100 space-y-2">
                  <span className="text-[10px] font-bold text-indigo-600 tracking-wider uppercase block">최종 확정 주제</span>
                  <h3 className="text-lg font-black text-indigo-950 leading-relaxed">
                    {selectedTitle}
                  </h3>
                  <div className="text-xs text-indigo-700">
                    테마: {selectedTheme} &bull; 배치 사진: {selectedImages.length}장
                  </div>
                </div>

                {/* Selected Images Sequence Preview */}
                <div className="space-y-3 bg-slate-50 p-4.5 rounded-2xl border border-slate-200">
                  <span className="text-xs font-bold text-slate-800 block">📸 본문에 순차 배치될 사진 스토리라인:</span>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                    {selectedImages.map((img, idx) => (
                      <div key={img.id} className="bg-white p-2 rounded-xl border border-slate-200 text-center space-y-1">
                        <img src={img.previewUrl} alt={img.title} className="w-full h-18 object-cover rounded-lg" />
                        <span className="text-[10px] font-bold text-indigo-600 block">섹션 #{idx + 1}</span>
                        <p className="text-[9px] text-slate-500 truncate">{img.title}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-6 border-t border-slate-100 flex justify-between">
                  <button
                    onClick={() => setStep(2)}
                    className="px-5 py-2.5 bg-slate-100 text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-200 transition cursor-pointer"
                  >
                    ← 주제 목록으로
                  </button>
                  <button
                    onClick={handleStartContentGeneration}
                    className="px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs rounded-xl transition shadow-md shadow-indigo-100 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    글 번호 발급 및 생성 시작하기
                  </button>
                </div>
              </div>
            ) : (
              <div className="text-center py-20 space-y-6">
                <div className="w-16 h-16 rounded-full border-4 border-indigo-100 border-t-indigo-600 animate-spin mx-auto"></div>
                <div className="space-y-2">
                  <h3 className="text-base font-bold text-slate-900">스튜디오 에디터가 정성껏 글을 엮고 있습니다</h3>
                  <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                    {genStatusText}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* STEP 4: Success Preview & Final Status Choice */}
        {step === 4 && generatedPost && (
          <div className="space-y-6">
            {saveSuccess ? (
              <div className="text-center py-16 space-y-4">
                <CheckCircle className="w-14 h-14 text-emerald-500 mx-auto" />
                <h3 className="text-lg font-bold text-slate-900">글이 최종 처리되었습니다!</h3>
                <p className="text-xs text-slate-500">내 글 관리 화면으로 이동합니다...</p>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-emerald-900">
                  <span className="flex items-center gap-2 font-bold">
                    <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                    성공적으로 글이 예약 생성되었습니다! 발급된 글 ID: #{issuedId}
                  </span>
                  <div className="flex items-center gap-2 self-end sm:self-center">
                    <Link
                      to={`/blog/${issuedId}`}
                      className="px-3 py-1 bg-white border border-emerald-200 text-emerald-700 font-bold rounded-lg hover:bg-emerald-100 transition"
                    >
                      미리보기 페이지로
                    </Link>
                  </div>
                </div>

                <div className="border border-slate-200 rounded-3xl p-6 bg-white space-y-6">
                  <h3 className="text-xs font-bold text-slate-400">👀 생성 결과 본문</h3>
                  <div className="space-y-4 border-t border-slate-100 pt-4">
                    <h1 className="text-xl font-bold text-slate-900">{generatedPost.title || selectedTitle}</h1>
                    <p className="text-xs text-slate-500">{generatedPost.description}</p>
                    <div className="h-px bg-slate-100"></div>
                    <div className="text-xs text-slate-600 space-y-4">
                      {(() => {
                        let contentObj: any = {};
                        try {
                          contentObj = typeof generatedPost.content === 'string' ? JSON.parse(generatedPost.content) : generatedPost.content;
                        } catch {}
                        return (
                          <>
                            {contentObj.intro && <p className="font-semibold italic">"{contentObj.intro}"</p>}
                            
                            <div className="space-y-3 pt-2">
                              <span className="text-xs font-bold text-slate-800 block">배치된 섹션별 사진 및 소제목:</span>
                              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                                {contentObj.sections?.map((s: any, idx: number) => (
                                  <div key={idx} className="bg-slate-50 border border-slate-200 p-3 rounded-xl space-y-2">
                                    {s.imageId && (
                                      <img src={`/api/hub/${s.imageId}`} alt={s.heading} className="w-full h-24 object-cover rounded-lg" />
                                    )}
                                    <span className="text-[10px] text-indigo-600 font-bold block">섹션 #{idx + 1}</span>
                                    <h5 className="font-bold text-slate-800 text-xs line-clamp-1">{s.heading}</h5>
                                    {s.caption && <p className="text-[10px] text-slate-400 italic line-clamp-1">{s.caption}</p>}
                                  </div>
                                ))}
                              </div>
                            </div>

                            {contentObj.summary && (
                              <div className="p-3 bg-indigo-50/50 rounded-xl border border-indigo-100 mt-4">
                                <span className="font-bold text-indigo-950 block mb-1">에디터 요약</span>
                                <p className="text-slate-600">{contentObj.summary}</p>
                              </div>
                            )}
                          </>
                        );
                      })()}
                    </div>
                  </div>
                </div>

                <div className="pt-6 border-t border-slate-100 flex flex-col sm:flex-row justify-between gap-3">
                  <button
                    onClick={() => handleFinalizePost(false)}
                    disabled={generating}
                    className="px-5 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-extrabold transition cursor-pointer"
                  >
                    임시 보관함에 보관
                  </button>

                  <button
                    onClick={() => setExportModalPost(generatedPost)}
                    className="px-5 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-extrabold transition shadow-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Share2 className="w-4 h-4" /> 블로그 서식 내보내기 (네이버 · 티스토리 · 브런치)
                  </button>

                  <button
                    onClick={() => handleFinalizePost(true)}
                    disabled={generating}
                    className="flex-1 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs rounded-xl transition shadow-md shadow-indigo-100 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Check className="w-4 h-4" /> 저장 및 공개 발행완료 (웹진 노출)
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* FLOATING SELECTION DOCK AT BOTTOM (Appears during Step 1 when >= 1 image selected) */}
      {step === 1 && selectedImages.length > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 w-11/12 max-w-4xl z-40">
          <div className="bg-slate-900/95 backdrop-blur-md text-white rounded-3xl p-4 shadow-2xl border border-slate-800 flex flex-col md:flex-row items-center justify-between gap-4">
            {/* Left: Tray of selected photos */}
            <div className="flex items-center gap-3 overflow-x-auto w-full md:w-auto py-1">
              <div className="shrink-0 flex items-center gap-1">
                <span className="text-xs font-bold text-indigo-400">선택한 사진</span>
                <span className="text-xs text-slate-400 font-semibold">({selectedImages.length}/5장)</span>
              </div>

              <div className="flex items-center gap-2">
                {selectedImages.map((img, idx) => (
                  <div key={img.id} className="relative group shrink-0">
                    <img
                      src={img.previewUrl}
                      alt={img.title}
                      className="w-12 h-12 object-cover rounded-xl border border-slate-700 shadow-xs"
                    />
                    {/* Index badge */}
                    <span className="absolute -top-1.5 -left-1.5 w-4.5 h-4.5 rounded-full bg-indigo-600 text-white text-[9px] font-black flex items-center justify-center shadow-xs">
                      #{idx + 1}
                    </span>

                    {/* Quick remove button */}
                    <button
                      onClick={(e) => { e.stopPropagation(); toggleSelectImage(img); }}
                      className="absolute -top-1.5 -right-1.5 w-4.5 h-4.5 rounded-full bg-slate-800 hover:bg-red-500 text-white text-[9px] flex items-center justify-center shadow-xs transition cursor-pointer"
                      title="선택 해제"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>

                    {/* Reorder controls on hover */}
                    <div className="absolute inset-x-0 bottom-0 bg-black/60 rounded-b-xl flex items-center justify-between px-1 py-0.5 opacity-0 group-hover:opacity-100 transition">
                      <button
                        onClick={(e) => { e.stopPropagation(); moveImageSequence(idx, 'left'); }}
                        disabled={idx === 0}
                        className="text-[9px] text-white disabled:opacity-30 hover:text-indigo-300 cursor-pointer"
                        title="순서 앞으로 이동"
                      >
                        ◀
                      </button>
                      <button
                        onClick={(e) => { e.stopPropagation(); moveImageSequence(idx, 'right'); }}
                        disabled={idx === selectedImages.length - 1}
                        className="text-[9px] text-white disabled:opacity-30 hover:text-indigo-300 cursor-pointer"
                        title="순서 뒤로 이동"
                      >
                        ▶
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Right: Next button */}
            <div className="flex items-center gap-2.5 shrink-0 w-full md:w-auto justify-end">
              {selectedImages.length === 1 && (
                <button
                  onClick={autoAddOneMoreAndRecommend}
                  className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 text-indigo-300 font-bold text-xs rounded-2xl transition cursor-pointer flex items-center gap-1 border border-slate-700"
                >
                  <Plus className="w-3.5 h-3.5" />
                  사진 1장 자동 추가
                </button>
              )}

              <button
                onClick={handleRequestRecommendations}
                className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-extrabold text-xs rounded-2xl transition shadow-lg cursor-pointer flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {selectedImages.length >= 2 ? (
                  `사진 감성 분석 & 주제 추천 (${selectedImages.length}장) →`
                ) : (
                  '주제 추천 시작하기 (2장 필요)'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <BlogExportModal post={exportModalPost} isOpen={!!exportModalPost} onClose={() => setExportModalPost(null)} />
    </div>
  );
}

// --- COMPONENT: MY POSTS (내 글 관리) ---
function MyPosts() {
  const [params,setParams]=useSearchParams();
  const { user,loading:authLoading } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'list' | 'edit' | 'review' | 'history'>('list');

  // Active Context Post for Management actions
  const [selectedPost, setSelectedPost] = useState<BlogPost | null>(null);
  const [exportModalPost, setExportModalPost] = useState<BlogPost | null>(null);

  // Edit states
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editContent, setEditContent] = useState<PostContent>({});
  const [imagePickerSection,setImagePickerSection]=useState<number|null>(null);
  const [saving, setSaving] = useState(false);

  // Review states
  const [reviewData, setReviewData] = useState<ReviewResult | null>(null);
  const [reviewing, setReviewing] = useState(false);

  // History states
  const [revisions, setRevisions] = useState<any[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  useEffect(() => {
    if(authLoading)return;
    setPosts([]);setSelectedPost(null);setReviewData(null);setRevisions([]);
    if (!user) {
      navigate('/login');
    } else {
      fetchMyPosts();
    }
  }, [user,authLoading]);

  const fetchMyPosts = () => {
    const uid=auth.currentUser?.uid;
    setLoading(true);
    safeApiCall('/api/action/my-posts')
      .then(data => {if(auth.currentUser?.uid===uid)setPosts(data.posts||[]);})
      .catch((err:any) => {if(auth.currentUser?.uid===uid)showToast(err.message||'보관함 조회 실패','error');})
      .finally(() => {if(auth.currentUser?.uid===uid)setLoading(false);});
  };

  // 1. Unpublish / Publish toggle
  const handleToggleStatus = async (post: BlogPost, isPublish: boolean) => {
    const confirmMsg = isPublish 
      ? '글을 공개 발행하시겠습니까? 공개 웹진에 즉시 노출됩니다.' 
      : '글 발행을 취소하고 임시 저장 상태로 변경하시겠습니까?';
    if (!window.confirm(confirmMsg)) return;

    try {
      await safeApiCall('/api/action/update-post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: post.id,
          expectedVersion:post.version,
          status: isPublish ? 'published' : 'draft'
        })
      });
      showToast(isPublish ? '글이 공개 발행되었습니다!' : '발행이 취소되어 임시 저장되었습니다.', 'success');
      fetchMyPosts();
    } catch (err: any) {
      showToast('상태 변경 실패: ' + err.message, 'error');
    }
  };

  // 2. Soft-delete
  const handleDeletePost = async (post: BlogPost) => {
    if (!window.confirm('글을 삭제하시겠습니까? 글 번호는 영구 소멸되며, 다시 생성되지 않습니다.')) return;
    try {
      await safeApiCall('/api/action/update-post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: post.id,
          expectedVersion:post.version,
          status: 'deleted'
        })
      });
      showToast('글이 삭제 처리되었습니다.', 'info');
      fetchMyPosts();
    } catch (err: any) {
      showToast('삭제 실패: ' + err.message, 'error');
    }
  };

  // 3. Initiate Edit panel
  const handleStartEdit = (post: BlogPost) => {
    setSelectedPost(post);
    setEditTitle(post.title);
    setEditDescription(post.description);
    setEditContent(JSON.parse(post.content));
    setImagePickerSection(null);
    setActiveTab('edit');
  };

  useEffect(()=>{const id=params.get('post');if(loading||!id)return;const p=posts.find(x=>String(x.id)===id);if(p){handleStartEdit(p);setParams({}, {replace:true});}},[posts,loading,params]);

  // Save edits
  const handleSaveEdits = async () => {
    if (!selectedPost) return;
    setSaving(true);
    try {
      await safeApiCall('/api/action/update-post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: selectedPost.id,
          expectedVersion:selectedPost.version,
          status: selectedPost.status,
          title: editTitle,
          description: editDescription,
          content: editContent
        })
      });
      showToast('수정 내용이 저장되었습니다.', 'success');
      fetchMyPosts();
      setActiveTab('list');
      setSelectedPost(null);
    } catch (err: any) {
      showToast('저장 실패: ' + err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  // 4. Initiate AI Review
  const handleStartReview = async (post: BlogPost) => {
    setSelectedPost(post);
    setReviewData(null);
    setActiveTab('review');
    setReviewing(true);

    try {
      const data = await safeApiCall('/api/action/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: post.id,expectedVersion:post.version })
      });
      setReviewData(data.reviewResult);
    } catch (err: any) {
      showToast('검수 실패: ' + err.message, 'error');
      setActiveTab('list');
      setSelectedPost(null);
    } finally {
      setReviewing(false);
    }
  };

  // Apply Review Suggestions
  const handleApplyReview = async () => {
    if (!selectedPost) return;
    if (!window.confirm('스마트 검수 제안을 최종 적용하시겠습니까? 적용 시 현재 상태는 이전 버전 이력(revisions)에 자동 안전 백업된 후 덮어쓰기 됩니다.')) return;
    setReviewing(true);
    try {
      await safeApiCall('/api/action/apply-review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: selectedPost.id,expectedVersion:selectedPost.version })
      });
      showToast('검수 개선안이 성공적으로 적용되었습니다!', 'success');
      fetchMyPosts();
      setActiveTab('list');
      setSelectedPost(null);
    } catch (err: any) {
      showToast('적용 오류: ' + err.message, 'error');
    } finally {
      setReviewing(false);
    }
  };

  // 5. Initiate Revision History
  const handleStartHistory = async (post: BlogPost) => {
    setSelectedPost(post);
    setRevisions([]);
    setActiveTab('history');
    setHistoryLoading(true);

    try {
      const data = await safeApiCall(`/api/action/revisions/${post.id}`);
      setRevisions(data.revisions || []);
    } catch (err: any) {
      showToast('이력 조회 오류', 'error');
    } finally {
      setHistoryLoading(false);
    }
  };

  // Restore specific version
  const handleRestoreVersion = async (versionNum: number) => {
    if (!selectedPost) return;
    if (!window.confirm(`버전 ${versionNum}으로 글 내용을 교체하시겠습니까? 현재 활성 본문도 새 버전 번호(백업)로 안전하게 저장됩니다.`)) return;
    setHistoryLoading(true);

    try {
      await safeApiCall('/api/action/restore-revision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: selectedPost.id,
          expectedVersion:selectedPost.version,
          version: versionNum
        })
      });
      showToast('이전 버전 복원이 완료되었습니다.', 'success');
      fetchMyPosts();
      setActiveTab('list');
      setSelectedPost(null);
    } catch (err: any) {
      showToast('복원 실패: ' + err.message, 'error');
    } finally {
      setHistoryLoading(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-10 space-y-6">
      {/* Title */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <Settings className="w-6 h-6 text-indigo-600" /> 내 글 관리 (작가 데스크)
          </h1>
          <p className="text-xs text-slate-400">발행한 포스트의 상태 변경, 삭제, 정밀 검수 및 버전 이력 복원, 블로그 서식 내보내기 등을 수행할 수 있습니다.</p>
        </div>
        {activeTab !== 'list' && (
          <button
            onClick={() => {
              setActiveTab('list');
              setSelectedPost(null);
            }}
            className="px-4 py-2 bg-slate-100 text-slate-600 text-xs rounded-xl font-bold hover:bg-slate-200 transition"
          >
            목록으로 돌아가기
          </button>
        )}
      </div>

      {/* VIEW TAB: LIST */}
      {activeTab === 'list' && (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
          {loading ? (
            <div className="p-8 text-center space-y-3">
              <RefreshCw className="w-8 h-8 animate-spin text-indigo-600 mx-auto" />
              <p className="text-xs text-slate-400">데이터베이스를 조회하는 중...</p>
            </div>
          ) : posts.length === 0 ? (
            <div className="p-16 text-center space-y-4">
              <FileText className="w-12 h-12 text-slate-300 mx-auto" />
              <h3 className="text-slate-800 font-bold text-sm">작성한 글이 아직 없습니다.</h3>
              <p className="text-slate-400 text-xs">글 작성 메뉴에서 새로운 감성 블로그 글을 써보세요.</p>
              <Link
                to="/studio"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 text-white font-bold text-xs rounded-xl hover:bg-indigo-700 transition"
              >
                <PenTool className="w-4 h-4" /> 첫 글 작성하기
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold text-xs">
                    <th className="p-4 pl-6 whitespace-nowrap w-28">ID / 테마</th>
                    <th className="p-4 min-w-[160px] max-w-[220px]">글 제목</th>
                    <th className="p-4 text-center whitespace-nowrap w-16">버전</th>
                    <th className="p-4 text-center whitespace-nowrap w-28">상태</th>
                    <th className="p-4 text-right pr-6 whitespace-nowrap">작업 관리</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {posts.map(post => (
                    <tr key={post.id} className="hover:bg-slate-50/50 transition">
                      <td className="p-4 pl-6 whitespace-nowrap">
                        <span className="font-mono font-bold text-slate-400 block mb-1">#{post.id}</span>
                        <span className="inline-flex items-center px-2 py-0.5 bg-indigo-50 text-indigo-700 border border-indigo-100 rounded-md font-bold text-[10px] whitespace-nowrap">
                          {post.theme}
                        </span>
                      </td>
                      <td className="p-4">
                        <div className="max-w-[170px] sm:max-w-[210px] md:max-w-[250px]">
                          <h3
                            className="font-bold text-slate-800 leading-snug truncate hover:text-indigo-600 transition cursor-pointer"
                            title={post.title}
                            onClick={() => navigate(`/blog/${post.id}`)}
                          >
                            {post.title}
                          </h3>
                          <p className="text-[10px] text-slate-400 truncate mt-0.5" title={post.description || ''}>
                            {post.description}
                          </p>
                        </div>
                      </td>
                      <td className="p-4 text-center font-bold text-indigo-600 whitespace-nowrap">
                        V{post.version}
                      </td>
                      <td className="p-4 text-center whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap border ${
                          post.status === 'published'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${post.status === 'published' ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                          {post.status === 'published' ? '공개발행' : '임시저장'}
                        </span>
                      </td>
                      <td className="p-4 text-right pr-6 space-x-1.5 whitespace-nowrap">
                        {/* Status Toggle */}
                        {post.status === 'published' ? (
                          <button
                            onClick={() => handleToggleStatus(post, false)}
                            className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg font-bold transition"
                          >
                            발행 취소
                          </button>
                        ) : (
                          <button
                            onClick={() => handleToggleStatus(post, true)}
                            className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold transition"
                          >
                            발행 하기
                          </button>
                        )}

                        {/* Detail Check */}
                        <Link
                          to={`/blog/${post.id}`}
                          className="inline-block px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-600 rounded-lg font-bold transition"
                        >
                          본문 읽기
                        </Link>

                        {/* Edit Content */}
                        <button
                          onClick={() => handleStartEdit(post)}
                          className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg font-bold transition"
                        >
                          편집
                        </button>

                        {/* Blog Export */}
                        <button
                          onClick={() => setExportModalPost(post)}
                          className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg font-bold inline-flex items-center gap-1 transition"
                          title="네이버 / 티스토리 / 브런치 서식 내보내기"
                        >
                          <Share2 className="w-3 h-3" /> 내보내기
                        </button>

                        {/* Run Review */}
                        <button
                          onClick={() => handleStartReview(post)}
                          className="px-2.5 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-lg font-bold inline-flex items-center gap-1 transition"
                        >
                          <Sparkles className="w-3 h-3" /> 글 검수
                        </button>

                        {/* Revisions list */}
                        <button
                          onClick={() => handleStartHistory(post)}
                          className="px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold inline-flex items-center gap-1 transition"
                        >
                          <RotateCcw className="w-3 h-3" /> 이력
                        </button>

                        {/* Delete post */}
                        <button
                          onClick={() => handleDeletePost(post)}
                          className="p-1.5 text-slate-300 hover:text-red-500 rounded-lg transition"
                          title="글 삭제"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab==='edit'&&selectedPost&&imagePickerSection!==null&&<ImageHubPicker initialTheme={selectedPost.theme} currentId={editContent.sections?.[imagePickerSection]?.imageId} onClose={()=>setImagePickerSection(null)} onSelect={img=>{const index=imagePickerSection;setEditContent(prev=>({...prev,sections:(prev.sections||[]).map((s,i)=>i===index?{...s,imageId:img.id,caption:'자료 이미지 · ImageHub ('+img.title+')'}:s)}));setImagePickerSection(null);showToast('이미지를 선택했습니다. 수정 내용 저장을 눌러 반영하세요.','success');}}/>}
      {/* VIEW TAB: EDIT PANEL */}
      {activeTab === 'edit' && selectedPost && (
        <div className="bg-white rounded-3xl border border-slate-200 p-8 shadow-xs space-y-6">
          <div className="pb-4 border-b border-slate-100">
            <h2 className="font-black text-slate-900 text-base">
              글 세부 내용 직접 편집 (ID: #{selectedPost.id})
            </h2><p className="mt-2 text-xs text-slate-500">현재 본문 {articleLength(editContent).toLocaleString()}자 · 권장 약 1,500자</p>
          </div>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-600">글 제목</label>
              <input
                type="text"
                value={editTitle}
                onChange={e => setEditTitle(e.target.value)}
                className="w-full px-4 py-2.5 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 focus:outline-hidden"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-600">대표 요약 설명</label>
              <input
                type="text"
                value={editDescription}
                onChange={e => setEditDescription(e.target.value)}
                className="w-full px-4 py-2.5 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 focus:outline-hidden"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-600">도입문 (Intro)</label>
              <textarea
                value={editContent.intro || ''}
                onChange={e => setEditContent({ ...editContent, intro: e.target.value })}
                rows={3}
                className="w-full px-4 py-2.5 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 focus:outline-hidden"
              />
            </div>

            {/* Sections list mapping */}
            <div className="space-y-4 pt-4">
              <h3 className="text-xs font-bold text-slate-800">문단 단락 설정 (Sections)</h3>
              {editContent.sections?.map((section, sIdx) => (
                <div key={sIdx} className="p-5 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black text-slate-400 uppercase">Section #{sIdx + 1}</span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-3">
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-500">문단 소제목</label>
                        <input
                          type="text"
                          value={section.heading}
                          onChange={e => {
                            const secs = [...(editContent.sections || [])];
                            secs[sIdx].heading = e.target.value;
                            setEditContent({ ...editContent, sections: secs });
                          }}
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs"
                        />
                      </div>
                      
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-500">문단 서술글 (paragraphs)</label>
                        <textarea
                          value={section.paragraphs.join('\n\n')}
                          onChange={e => {
                            const secs = [...(editContent.sections || [])];
                            secs[sIdx].paragraphs = e.target.value.split('\n\n').filter(p => p);
                            setEditContent({ ...editContent, sections: secs });
                          }}
                          rows={4}
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs leading-relaxed"
                          placeholder="문단 한 개씩 더블 개행(엔터 두 번)으로 문단을 분할해 기록하세요."
                        />
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-500">문단 이미지 · ImageHub</label>
                        <div className="flex flex-wrap items-center gap-2">
                          <button type="button" onClick={()=>setImagePickerSection(sIdx)} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 text-white px-3.5 py-2.5 text-xs font-bold hover:bg-indigo-700"><ImageIcon className="w-4 h-4"/>{section.imageId?'이미지 다시 선택':'이미지 선택'}</button>
                          {section.imageId&&<button type="button" onClick={()=>setEditContent(prev=>({...prev,sections:(prev.sections||[]).map((s,i)=>i===sIdx?{...s,imageId:undefined,caption:''}:s)}))} className="px-3 py-2.5 border rounded-xl text-xs font-semibold text-slate-600">이미지 제거</button>}
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-500">이미지 설명 캡션</label>
                        <input
                          type="text"
                          value={section.caption || ''}
                          onChange={e => {
                            const secs = [...(editContent.sections || [])];
                            secs[sIdx].caption = e.target.value;
                            setEditContent({ ...editContent, sections: secs });
                          }}
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs"
                          placeholder="사진 하단 캡션 문구"
                        />
                      </div>

                      {section.imageId && (
                        <div className="pt-2">
                          <span className="text-[9px] block text-slate-400 font-bold mb-1">현재 적용 사진 미리보기</span>
                          <div className="h-28 rounded-lg overflow-hidden border bg-slate-100 max-w-[200px]">
                            <img 
                              key={section.imageId}
                              src={`/api/hub/${encodeURIComponent(section.imageId)}`} 
                              alt="preview" 
                              className="w-full h-full object-cover"
                              onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-1.5 pt-4">
              <label className="text-xs font-bold text-slate-600">요약 및 소감 (Summary)</label>
              <textarea
                value={editContent.summary || ''}
                onChange={e => setEditContent({ ...editContent, summary: e.target.value })}
                rows={3}
                className="w-full px-4 py-2.5 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 focus:outline-hidden"
              />
            </div>
          </div>

          <div className="pt-6 border-t border-slate-100 flex justify-end gap-3">
            <button
              onClick={() => {
                setActiveTab('list');
                setSelectedPost(null);
              }}
              className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl text-xs font-bold"
            >
              취소
            </button>
            <button
              onClick={handleSaveEdits}
              disabled={saving}
              className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold disabled:bg-indigo-400 flex items-center gap-1.5 shadow-sm"
            >
              {saving && <RefreshCw className="w-4 h-4 animate-spin" />}
              수정 완료 저장
            </button>
          </div>
        </div>
      )}

      {/* VIEW TAB: AI REVIEW (검수) */}
      {activeTab === 'review' && selectedPost && (
        <div className="bg-white rounded-3xl border border-slate-200 p-8 shadow-xs space-y-6">
          <div className="pb-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="font-black text-slate-900 text-base flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-indigo-600" /> 정밀 에디터 선택 검수 (ID: #{selectedPost.id})
            </h2>
          </div>

          {reviewing ? (
            <div className="text-center py-16 space-y-5">
              <div className="w-12 h-12 rounded-full border-4 border-amber-100 border-t-amber-500 animate-spin mx-auto"></div>
              <div className="space-y-1.5">
                <h3 className="text-sm font-bold text-slate-900">글을 꼼꼼하게 읽고 검수 보고서를 작성 중입니다</h3>
                <p className="text-xs text-slate-400 leading-relaxed">오타 정정, 어조 최적화, 문맥의 조화도를 검수하고 완성 제안서를 도출합니다.</p>
              </div>
            </div>
          ) : reviewData ? (
            <div className="space-y-6">
              {/* Scorecard */}
              <div className="bg-gradient-to-r from-amber-500 to-indigo-600 p-6 rounded-2xl text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
                <div>
                  <span className="text-[10px] font-bold bg-white/20 px-2 py-0.5 rounded-full uppercase tracking-wider">Editor Score</span>
                  <h3 className="text-4xl font-black mt-2">{reviewData.score} <span className="text-xs font-normal">/ 100점</span></h3>
                  <p className="text-[11px] text-slate-100 mt-1">감성 지수 및 문법 정밀도가 최상급 수준인지 검수 완료하였습니다.</p>
                </div>
                <button
                  onClick={handleApplyReview}
                  className="px-5 py-3 bg-white text-indigo-950 hover:bg-slate-50 transition font-black text-xs rounded-xl shadow-md cursor-pointer self-start sm:self-center"
                >
                  ✨ 개선안 본문 덮어쓰기 적용
                </button>
              </div>

              {/* Strengths & Weaknesses */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-emerald-50/50 p-5 rounded-2xl border border-emerald-100 space-y-2.5 text-xs text-slate-700">
                  <h4 className="font-bold text-emerald-800 flex items-center gap-1">
                    <CheckCircle className="w-4 h-4 text-emerald-600" /> 우수한 핵심 강점
                  </h4>
                  <ul className="list-disc pl-4 space-y-1 leading-relaxed">
                    {reviewData.strengths.map((str, idx) => <li key={idx}>{str}</li>)}
                  </ul>
                </div>

                <div className="bg-rose-50/50 p-5 rounded-2xl border border-rose-100 space-y-2.5 text-xs text-slate-700">
                  <h4 className="font-bold text-rose-800 flex items-center gap-1">
                    <AlertCircle className="w-4 h-4 text-rose-600" /> 수정 및 개선 여지
                  </h4>
                  <ul className="list-disc pl-4 space-y-1 leading-relaxed">
                    {reviewData.weaknesses.map((weak, idx) => <li key={idx}>{weak}</li>)}
                  </ul>
                </div>
              </div>

              {/* Side by side Diff Concept */}
              <div className="border border-slate-200 rounded-3xl overflow-hidden text-xs">
                <div className="bg-slate-50 p-3 border-b border-slate-200 font-bold text-slate-700 text-center uppercase tracking-wide">
                  전문 에디터가 제안하는 검수 교정 개선안 본문
                </div>
                <div className="p-6 space-y-4">
                  <div className="space-y-1">
                    <span className="text-[10px] text-slate-400 font-bold uppercase">개선안 제목</span>
                    <h4 className="font-bold text-slate-800 text-sm">{reviewData.improvedText.title}</h4>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] text-slate-400 font-bold uppercase">개선안 설명</span>
                    <p className="text-slate-600">{reviewData.improvedText.description}</p>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] text-slate-400 font-bold uppercase">개선안 도입부</span>
                    <p className="text-slate-600 leading-relaxed italic">"{reviewData.improvedText.intro}"</p>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="text-center py-8">
              <AlertCircle className="w-8 h-8 text-red-500 mx-auto mb-2" />
              <p className="text-xs text-slate-500">결과가 존재하지 않습니다. 다시 시도해 주세요.</p>
            </div>
          )}
        </div>
      )}

      {/* VIEW TAB: REVISION HISTORY (이전 버전 복원) */}
      {activeTab === 'history' && selectedPost && (
        <div className="bg-white rounded-3xl border border-slate-200 p-8 shadow-xs space-y-6">
          <div className="pb-4 border-b border-slate-100">
            <h2 className="font-black text-slate-900 text-base">
              역사적 버전 이력 확인 및 안전 복원 (ID: #{selectedPost.id})
            </h2>
            <p className="text-xs text-slate-400">덮어쓰기되거나 개선되기 이전 단계로 안전하게 되돌립니다. 복원 전 현재 내용 또한 최신 버전으로 선백업됩니다.</p>
          </div>

          {historyLoading ? (
            <div className="text-center py-12">
              <RefreshCw className="w-6 h-6 animate-spin text-indigo-600 mx-auto" />
              <p className="text-xs text-slate-400 mt-2">이전 세이브 포인트를 읽어오고 있습니다...</p>
            </div>
          ) : revisions.length === 0 ? (
            <div className="text-center py-12 text-slate-400 text-xs">
              <AlertCircle className="w-8 h-8 mx-auto mb-2 text-slate-300" />
              <span>백업 이력이 존재하지 않습니다. 수정 및 검수가 발생해야 첫 백업이 자동 생성됩니다.</span>
            </div>
          ) : (
            <div className="space-y-4">
              {revisions.map((rev, idx) => (
                <div key={idx} className="p-5 border border-slate-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-slate-300 transition text-xs">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-indigo-600 text-sm">Ver. {rev.version}</span>
                      <span className="px-2 py-0.5 bg-slate-100 rounded-sm font-semibold text-[9px] text-slate-400">
                        {new Date(rev.revisionsSavedAt || rev.updated).toLocaleString()} 백업됨
                      </span>
                    </div>
                    <p className="font-bold text-slate-800 text-xs truncate max-w-md">{rev.title}</p>
                    <p className="text-[10px] text-slate-400 line-clamp-1">{rev.description}</p>
                  </div>

                  <button
                    onClick={() => handleRestoreVersion(rev.version)}
                    className="px-4 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-600 font-extrabold text-xs rounded-xl transition self-start sm:self-center"
                  >
                    이 버전으로 복원하기
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <BlogExportModal post={exportModalPost} isOpen={!!exportModalPost} onClose={() => setExportModalPost(null)} />
    </div>
  );
}

// --- APP ROOT COMPONENT ---
function MainApp() {
  return (
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter>
          <AppLayout />
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  );
}


function ReviewTestHarness(){
 const audit=useIndexAudit('https://moviedown.store');
 const paths=['/blog/2026122400002','/blog/this-article-does-not-exist','/api/review-test-forbidden'];
 return <main><h1>점검 테스트</h1><button onClick={()=>void audit.run(paths[0])}>실제 기사 점검</button><button onClick={()=>void audit.run(paths[1])}>없는 기사 점검</button><button onClick={()=>void audit.runMany(paths)}>일괄 점검</button><p>{audit.progress}</p>{paths.map(path=><section key={path}><h2>{path}</h2>{audit.results[path]&&<AuditResultView result={audit.results[path]}/>}</section>)}</main>;
}
export default function App(){return new URLSearchParams(window.location.search).has('review-test')?<ReviewTestHarness/>:<MainApp/>;}
