import React, { useState, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { GoogleGenAI, Type, Schema, Modality } from "@google/genai";
import { 
  ArrowLeftRight, 
  Languages, 
  Info, 
  Sparkles, 
  Globe, 
  Loader2, 
  Quote, 
  Copy, 
  Volume2, 
  Check,
  ArrowLeft,
  ChevronDown
} from 'lucide-react';

// --- Configuration ---
const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

// --- Types ---
interface AnalysisResult {
  translated_text: string;
  dialect_name: string;
  country_code: string;
  dialect_emoji: string;
  brief_cultural_note: string;
}

const SUPPORTED_DIALECTS = [
  { id: 'egyptian', name: 'مصري', emoji: '🇪🇬' },
  { id: 'saudi', name: 'سعودي', emoji: '🇸🇦' },
  { id: 'levantine', name: 'شامي', emoji: '🇸🇾' },
  { id: 'maghrebi', name: 'مغربي', emoji: '🇲🇦' },
  { id: 'iraqi', name: 'عراقي', emoji: '🇮🇶' },
  { id: 'gulf', name: 'خليجي', emoji: '🇦🇪' },
  { id: 'sudanese', name: 'سوداني', emoji: '🇸🇩' },
];

// --- Utils ---
const decodeBase64 = (base64: string) => {
  const binaryString = atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
};

const decodeAudioData = async (
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number,
  numChannels: number,
): Promise<AudioBuffer> => {
  const dataInt16 = new Int16Array(data.buffer);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
};

// --- Components ---

const Header = () => (
  <header className="w-full py-6 px-4 md:px-8 flex justify-between items-center glass-panel sticky top-0 z-50 shadow-sm">
    <div className="flex items-center gap-3">
      <div className="w-10 h-10 bg-teal-600 rounded-lg flex items-center justify-center text-white">
        <Languages size={24} />
      </div>
      <div>
        <h1 className="text-2xl font-bold text-slate-800 leading-none">لهجاتكم</h1>
        <p className="text-xs text-slate-500 font-medium">مترجم اللهجات العربية الذكي</p>
      </div>
    </div>
    <a 
      href="https://ain-labs.com" 
      target="_blank" 
      rel="noopener noreferrer"
      className="hidden md:flex flex-col items-end group"
    >
      <span className="text-xs text-slate-400">تطوير</span>
      <span className="text-3xl font-black text-teal-700 group-hover:text-teal-500 transition-colors tracking-tighter">Ain Labs</span>
    </a>
  </header>
);

const Footer = () => (
  <footer className="w-full py-8 mt-12 text-center text-slate-400 text-sm">
    <p>© {new Date().getFullYear()} لهجاتكم. تم التطوير بواسطة <a href="https://ain-labs.com" className="text-teal-600 hover:underline font-bold">Ain Labs</a></p>
  </footer>
);

const App = () => {
  const [inputText, setInputText] = useState('');
  const [analyzedText, setAnalyzedText] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState('');
  const [isFushaToDialect, setIsFushaToDialect] = useState(false);
  const [selectedTargetDialect, setSelectedTargetDialect] = useState(SUPPORTED_DIALECTS[0]);
  const [copyingSource, setCopyingSource] = useState(false);
  const [copyingResult, setCopyingResult] = useState(false);
  const [isPlayingAudio, setIsPlayingAudio] = useState<string | null>(null);
  
  const audioContextRef = useRef<AudioContext | null>(null);

  const toggleMode = () => {
    setIsFushaToDialect(!isFushaToDialect);
    setResult(null);
    setInputText('');
  };

  const handleCopy = async (text: string, type: 'source' | 'result') => {
    await navigator.clipboard.writeText(text);
    if (type === 'source') {
      setCopyingSource(true);
      setTimeout(() => setCopyingSource(false), 2000);
    } else {
      setCopyingResult(true);
      setTimeout(() => setCopyingResult(false), 2000);
    }
  };

  const playTTS = async (text: string, id: string) => {
    if (isPlayingAudio || !text.trim()) return;
    setIsPlayingAudio(id);
    try {
      if (!audioContextRef.current) {
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      }
      const ctx = audioContextRef.current;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash-preview-tts",
        contents: [{ parts: [{ text: `Say clearly: ${text}` }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (base64Audio) {
        const audioBuffer = await decodeAudioData(decodeBase64(base64Audio), ctx, 24000, 1);
        const source = ctx.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(ctx.destination);
        source.onended = () => setIsPlayingAudio(null);
        source.start();
      } else {
        setIsPlayingAudio(null);
      }
    } catch (err) {
      console.error('TTS Error:', err);
      setIsPlayingAudio(null);
    }
  };

  const handleAnalyze = async () => {
    if (!inputText.trim()) return;
    
    setLoading(true);
    setError('');
    setResult(null);
    setAnalyzedText(inputText);

    try {
      const responseSchema: Schema = {
        type: Type.OBJECT,
        properties: {
          translated_text: {
            type: Type.STRING,
            description: isFushaToDialect ? `The Modern Standard Arabic input translated specifically to the ${selectedTargetDialect.name} dialect.` : "The input sentence translated to Modern Standard Arabic (Fusha).",
          },
          dialect_name: {
            type: Type.STRING,
            description: "The name of the dialect detected or produced (e.g., مصري, حجازي, شامي).",
          },
          country_code: {
            type: Type.STRING,
            description: "The ISO 3166-1 alpha-2 country code.",
          },
          dialect_emoji: {
            type: Type.STRING,
            description: "Emoji representing the vibe.",
          },
          brief_cultural_note: {
            type: Type.STRING,
            description: "Short cultural fact about the dialect.",
          },
        },
        required: ["translated_text", "dialect_name", "country_code", "dialect_emoji", "brief_cultural_note"],
      };

      const systemPrompt = isFushaToDialect 
        ? `You are an expert Arabic linguist. Translate Modern Standard Arabic to the ${selectedTargetDialect.name} dialect naturally. Ensure it sounds like an authentic speaker from that region. Always respond in valid JSON.`
        : "You are an expert Arabic linguist. Identify the specific regional dialect and convert it to Modern Standard Arabic. Always respond in valid JSON.";

      const result = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: [{ role: 'user', parts: [{ text: inputText }] }],
        config: {
          responseMimeType: 'application/json',
          responseSchema: responseSchema,
          systemInstruction: systemPrompt,
        },
      });

      const jsonText = result.text;
      if (jsonText) {
        setResult(JSON.parse(jsonText));
      }
    } catch (err) {
      console.error(err);
      setError("حدث خطأ أثناء المعالجة. يرجى المحاولة مرة أخرى.");
    } finally {
      setLoading(false);
    }
  };

  const getFlagUrl = (code: string) => `https://flagcdn.com/w80/${code.toLowerCase()}.png`;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-800">
      <Header />

      <main className="flex-grow container mx-auto px-4 py-8 flex flex-col items-center">
        
        {/* Hero Section */}
        <div className="text-center max-w-2xl mx-auto mb-10">
          <h2 className="text-4xl md:text-5xl font-extrabold text-slate-800 mb-4 tracking-tight">
            بوابة <span className="text-teal-600">اللهجات العربية</span>
          </h2>
          <div className="flex items-center justify-center gap-4 bg-white p-2 rounded-2xl shadow-sm border border-slate-200 w-fit mx-auto px-6">
            <span className={`font-bold transition-colors ${!isFushaToDialect ? 'text-teal-600' : 'text-slate-400'}`}>اللهجة</span>
            <button onClick={toggleMode} className="p-2 bg-slate-100 rounded-full hover:bg-teal-50 hover:text-teal-600 transition-all active:scale-95 shadow-inner">
               <ArrowLeftRight size={18} className={`transition-transform duration-500 ${isFushaToDialect ? 'rotate-180' : 'rotate-0'}`} />
            </button>
            <span className={`font-bold transition-colors ${isFushaToDialect ? 'text-teal-600' : 'text-slate-400'}`}>الفصحى</span>
          </div>
        </div>

        {/* Translation Workspace */}
        <div className="w-full max-w-6xl grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
          
          {/* Input Panel (On the Right in RTL, order-1) */}
          <div className="order-1 flex flex-col gap-4">
            
            {/* Dialect Selection UI (Only for Fusha to Dialect) */}
            {isFushaToDialect && (
              <div className="bg-white p-3 rounded-2xl shadow-sm border border-slate-200 animate-fade-in">
                <p className="text-xs font-bold text-slate-400 mb-3 px-2">اختر اللهجة المستهدفة:</p>
                <div className="flex flex-wrap gap-2">
                  {SUPPORTED_DIALECTS.map((d) => (
                    <button
                      key={d.id}
                      onClick={() => setSelectedTargetDialect(d)}
                      className={`
                        px-4 py-2 rounded-xl text-sm font-bold transition-all flex items-center gap-2 border
                        ${selectedTargetDialect.id === d.id 
                          ? 'bg-teal-600 text-white border-teal-600 shadow-md scale-105' 
                          : 'bg-white text-slate-600 border-slate-200 hover:border-teal-300'
                        }
                      `}
                    >
                      <span>{d.emoji}</span>
                      <span>{d.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="bg-white rounded-3xl shadow-xl border border-slate-200 overflow-hidden focus-within:ring-4 focus-within:ring-teal-100 transition-all">
              <div className="p-4 bg-slate-50 border-b border-slate-100 flex justify-between items-center">
                <span className="text-sm font-bold text-slate-500 flex items-center gap-2">
                   <Quote size={14} className="text-teal-500" />
                   {isFushaToDialect ? 'النص بالفصحى' : 'النص باللهجة'}
                </span>
                <div className="flex gap-2">
                  <button 
                    onClick={() => handleCopy(inputText, 'source')} 
                    className="p-2 hover:bg-slate-200 rounded-lg text-slate-400 hover:text-teal-600 transition-colors"
                    title="نسخ"
                  >
                    {copyingSource ? <Check size={18} /> : <Copy size={18} />}
                  </button>
                  <button 
                    onClick={() => playTTS(inputText, 'source')} 
                    className={`p-2 hover:bg-slate-200 rounded-lg transition-colors ${isPlayingAudio === 'source' ? 'text-teal-600 animate-pulse' : 'text-slate-400 hover:text-teal-600'}`}
                    title="استماع"
                  >
                    <Volume2 size={18} />
                  </button>
                </div>
              </div>
              <textarea
                className="w-full min-h-[200px] p-6 text-xl md:text-2xl bg-transparent border-none outline-none resize-none placeholder-slate-300"
                placeholder={isFushaToDialect ? "اكتب هنا بالفصحى.." : "اكتب هنا بأي لهجة.."}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                dir="auto"
              />
              <div className="p-4 flex justify-end bg-slate-50/50">
                 <button
                    onClick={handleAnalyze}
                    disabled={loading || !inputText.trim()}
                    className={`
                      flex items-center gap-2 px-8 py-3 rounded-xl font-bold text-white transition-all
                      ${loading || !inputText.trim() 
                        ? 'bg-slate-300 cursor-not-allowed' 
                        : 'bg-teal-600 hover:bg-teal-700 hover:shadow-lg hover:-translate-y-0.5 active:translate-y-0'
                      }
                    `}
                  >
                    {loading ? <Loader2 className="animate-spin" size={20} /> : <ArrowLeft size={20} className="lg:hidden" />}
                    <span>{loading ? 'جاري التحليل...' : 'ترجم الآن'}</span>
                  </button>
              </div>
            </div>
            
            {!result && !loading && !isFushaToDialect && (
              <div className="flex flex-wrap gap-2 justify-center lg:justify-start">
                {['شلونك يا بطل؟', 'عايز أروح مشوار', 'بزاف مزيان'].map((text) => (
                  <button
                    key={text}
                    onClick={() => setInputText(text)}
                    className="px-3 py-1 bg-white border border-slate-200 rounded-full text-xs text-slate-500 hover:border-teal-400 hover:text-teal-600 transition-colors"
                  >
                    {text}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Result Panel (On the Left in RTL, order-2) */}
          <div className="order-2 min-h-[300px]">
            {loading ? (
              <div className="h-full flex flex-col items-center justify-center p-12 bg-white/50 rounded-3xl border-2 border-dashed border-slate-200">
                <Loader2 className="animate-spin text-teal-500 mb-4" size={48} />
                <p className="text-slate-500 font-bold">ذكاء "لهجاتكم" يحلل النص...</p>
              </div>
            ) : result ? (
              <div className="bg-white rounded-3xl shadow-xl overflow-hidden border border-slate-100 animate-fade-in-up h-full flex flex-col">
                <div className="bg-gradient-to-l from-teal-600 to-emerald-700 p-6 text-white relative">
                   <div className="flex items-center gap-4 relative z-10">
                      <div className="relative">
                        <div className="w-16 h-16 rounded-full bg-white/20 backdrop-blur-md border border-white/50 flex items-center justify-center text-3xl">
                          {result.dialect_emoji}
                        </div>
                        <img 
                          src={getFlagUrl(result.country_code)} 
                          className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full border-2 border-white object-cover"
                        />
                      </div>
                      <div>
                         <div className="inline-flex items-center gap-1 bg-white/20 px-2 py-0.5 rounded-full text-[10px] font-bold mb-1">
                           <Globe size={10} />
                           {result.dialect_name}
                         </div>
                         <h3 className="text-lg font-bold leading-none">{isFushaToDialect ? 'الترجمة للهجة' : 'الترجمة للفصحى'}</h3>
                      </div>
                   </div>
                </div>
                
                <div className="p-6 flex-grow flex flex-col">
                  <div className="flex-grow">
                    <p className="text-2xl text-slate-800 font-serif leading-relaxed mb-6">
                      {result.translated_text}
                    </p>
                    <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100">
                      <p className="text-sm text-slate-600 leading-relaxed italic">
                         "{result.brief_cultural_note}"
                      </p>
                    </div>
                  </div>

                  <div className="mt-6 pt-4 border-t border-slate-100 flex justify-between items-center">
                    <div className="flex gap-2">
                       <button 
                        onClick={() => handleCopy(result.translated_text, 'result')} 
                        className="flex items-center gap-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-slate-600 text-sm font-bold transition-all"
                      >
                        {copyingResult ? <Check size={16} /> : <Copy size={16} />}
                        نسخ
                      </button>
                      <button 
                        onClick={() => playTTS(result.translated_text, 'result')} 
                        className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-all ${isPlayingAudio === 'result' ? 'bg-teal-100 text-teal-700 animate-pulse' : 'bg-slate-100 hover:bg-slate-200 text-slate-600'}`}
                      >
                        <Volume2 size={16} />
                        استماع
                      </button>
                    </div>
                    <span className="text-[10px] text-slate-400 font-medium flex items-center gap-1">
                      <Sparkles size={10} className="text-yellow-500" /> تحليل ذكي
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="h-full flex flex-col items-center justify-center p-12 bg-slate-100/50 rounded-3xl border-2 border-dashed border-slate-200 text-slate-400">
                <Info size={40} className="mb-4 opacity-20" />
                <p className="text-center">أدخل نصاً في المربع المقابل لعرض النتائج هنا</p>
              </div>
            )}
          </div>
        </div>

        {error && (
          <div className="mt-8 p-4 bg-red-50 text-red-600 rounded-xl border border-red-100 flex items-center gap-2">
            <Info size={20} />
            {error}
          </div>
        )}

      </main>

      <Footer />
    </div>
  );
};

const container = document.getElementById('root');
if (container) {
  const root = createRoot(container);
  root.render(<App />);
}