/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import { 
  User, 
  Calendar, 
  Users, 
  Phone, 
  Award, 
  BookOpen, 
  Camera, 
  Plus, 
  Download,
  Trash2,
  ChevronRight,
  Home,
  Info,
  LayoutDashboard,
  ArrowLeft,
  Heart,
  LogOut,
  LogIn,
  Loader2
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  signInWithPopup, 
  GoogleAuthProvider, 
  onAuthStateChanged, 
  signOut,
  User as FirebaseUser 
} from 'firebase/auth';
import { 
  collection, 
  addDoc, 
  onSnapshot, 
  query, 
  where, 
  orderBy,
  serverTimestamp,
  getDocFromServer,
  doc
} from 'firebase/firestore';
import { auth, db } from './firebase';

// Error handling spec for Firestore operations
enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// URL da imagem fornecida pelo usuário
const APP_LOGO = "https://storage.googleapis.com/generativeai-downloads/images/sxs/ais-dev-u6wjdbvvpckuxzp5s2fmtd-203542221917.us-west1.run.app/logo.png"; 

interface StudentData {
  name: string;
  photo: string | null;
  birthDate: string;
  responsibleName: string;
  contactNumber: string;
  graduation: string;
  educator: string;
  projectName: string;
}

const INITIAL_DATA: StudentData = {
  name: '',
  photo: null,
  birthDate: '',
  responsibleName: '',
  contactNumber: '',
  graduation: '',
  educator: '',
  projectName: 'Renascer dos Palmares',
};

type ViewState = 'home' | 'register' | 'card' | 'dashboard' | 'login';

export default function App() {
  const [view, setView] = useState<ViewState>('home');
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [students, setStudents] = useState<StudentData[]>([]);
  const [student, setStudent] = useState<StudentData>(INITIAL_DATA);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Auth State Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
      if (!currentUser) {
        setView('login');
      } else {
        setView('home');
        testConnection();
      }
    });
    return () => unsubscribe();
  }, []);

  // Fetch Students Listener
  useEffect(() => {
    if (!user) return;

    const path = 'students';
    const q = query(
      collection(db, path),
      where('uid', '==', user.uid),
      orderBy('createdAt', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const studentList = snapshot.docs.map(doc => ({
        ...doc.data(),
        id: doc.id
      })) as any[];
      setStudents(studentList);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    });

    return () => unsubscribe();
  }, [user]);

  async function testConnection() {
    try {
      await getDocFromServer(doc(db, 'test', 'connection'));
    } catch (error) {
      if(error instanceof Error && error.message.includes('the client is offline')) {
        console.error("Please check your Firebase configuration. ");
      }
    }
  }

  const handleLogin = async () => {
    setLoginError(null);
    try {
      const provider = new GoogleAuthProvider();
      // Force select account to avoid some silent failures
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
    } catch (error: any) {
      console.error("Login Error:", error);
      if (error.code === 'auth/popup-blocked') {
        setLoginError("O navegador bloqueou a janela de login. Por favor, permita pop-ups para este site.");
      } else if (error.code === 'auth/cancelled-popup-request') {
        setLoginError("O login foi cancelado. Tente novamente.");
      } else if (error.code === 'auth/popup-closed-by-user') {
        setLoginError("A janela de login foi fechada antes de completar.");
      } else {
        setLoginError("Ocorreu um erro ao tentar entrar. Tente novamente.");
      }
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
      setView('login');
    } catch (error) {
      console.error("Logout Error:", error);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setStudent(prev => ({ ...prev, [name]: value }));
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const MAX_WIDTH = 400;
          const MAX_HEIGHT = 400;
          let width = img.width;
          let height = img.height;

          if (width > height) {
            if (width > MAX_WIDTH) {
              height *= MAX_WIDTH / width;
              width = MAX_WIDTH;
            }
          } else {
            if (height > MAX_HEIGHT) {
              width *= MAX_HEIGHT / height;
              height = MAX_HEIGHT;
            }
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0, width, height);
          
          // Compress to JPEG with 0.7 quality
          const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.7);
          setStudent(prev => ({ ...prev, photo: compressedDataUrl }));
        };
        img.src = reader.result as string;
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    if (student.name && student.responsibleName) {
      setIsSaving(true);
      const path = 'students';
      try {
        await addDoc(collection(db, path), {
          ...student,
          uid: user.uid,
          createdAt: serverTimestamp()
        });
        setView('card');
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      } finally {
        setIsSaving(false);
      }
    }
  };

  const resetForm = () => {
    setStudent(INITIAL_DATA);
    setView('home');
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-[#009739] animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900 pb-12">
      {/* Header with Brazilian Colors */}
      <header className="relative h-56 bg-[#009739] flex flex-col items-center justify-center overflow-hidden">
        <div className="absolute top-0 left-0 w-full h-full opacity-10">
          <div className="absolute top-[-50%] left-[-10%] w-[120%] h-[200%] bg-[#FEDD00] rotate-12 transform origin-center"></div>
        </div>
        
        <motion.div 
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          className="z-10 flex flex-col items-center"
        >
          {/* Logo no Header */}
          <div className="w-20 h-20 bg-white rounded-full p-1 shadow-lg mb-3 border-2 border-[#FEDD00] overflow-hidden">
             <img 
               src={APP_LOGO} 
               alt="Logo Renascer dos Palmares" 
               className="w-full h-full object-contain rounded-full"
               referrerPolicy="no-referrer"
             />
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight drop-shadow-md">
            Renascer dos Palmares
          </h1>
          <p className="text-[#FEDD00] text-xs font-medium uppercase tracking-widest mt-1">Capoeira Angola</p>
        </motion.div>
        
        {/* Decorative Blue Circle */}
        <div className="absolute bottom-[-40px] right-[-20px] w-32 h-32 bg-[#012169] rounded-full opacity-20 blur-xl"></div>
        
        {view !== 'home' && view !== 'login' && (
          <button 
            onClick={() => setView('home')}
            className="absolute top-6 left-6 z-30 p-2 bg-white/20 backdrop-blur-md rounded-full text-white hover:bg-white/30 transition-all"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
        )}

        {user && (
          <button 
            onClick={handleLogout}
            className="absolute top-6 right-6 z-30 p-2 bg-white/20 backdrop-blur-md rounded-full text-white hover:bg-white/30 transition-all"
          >
            <LogOut className="w-5 h-5" />
          </button>
        )}
      </header>

      <main className="max-w-md mx-auto -mt-8 px-4 relative z-20">
        <AnimatePresence mode="wait">
          {view === 'login' && (
            <motion.div
              key="login"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="bg-white rounded-3xl shadow-xl p-8 border border-slate-100 text-center"
            >
              <div className="w-20 h-20 bg-green-50 rounded-full flex items-center justify-center mx-auto mb-6 text-[#009739]">
                <LogIn className="w-10 h-10" />
              </div>
              <h2 className="text-2xl font-bold text-slate-800">Acesse sua conta</h2>
              <p className="text-slate-500 mt-2 mb-8">
                Faça login para salvar e gerenciar os dados dos seus alunos com segurança.
              </p>

              {loginError && (
                <motion.div 
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="mb-6 p-4 bg-red-50 border border-red-100 rounded-xl text-red-600 text-sm font-medium"
                >
                  {loginError}
                </motion.div>
              )}

              <button
                onClick={handleLogin}
                className="w-full flex items-center justify-center gap-3 bg-white border border-slate-200 text-slate-700 font-bold py-4 rounded-xl shadow-sm hover:bg-slate-50 active:scale-[0.98] transition-all"
              >
                <img src="https://www.google.com/favicon.ico" alt="Google" className="w-5 h-5" />
                Entrar com Google
              </button>
            </motion.div>
          )}

          {view === 'home' && (
            <motion.div
              key="home"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="space-y-6"
            >
              {/* Welcome Card with Logo */}
              <div className="bg-white rounded-3xl shadow-xl p-8 border border-slate-100 relative overflow-hidden">
                <div className="absolute top-0 right-0 w-32 h-32 bg-green-50 rounded-full -mr-16 -mt-16 opacity-50"></div>
                
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <h2 className="text-2xl font-bold text-slate-800 relative z-10">Bem-vindo!</h2>
                    <p className="text-slate-500 mt-2 relative z-10 text-sm leading-relaxed">
                      O projeto Renascer dos Palmares visa o desenvolvimento integral de crianças e jovens através da Capoeira Angola e educação.
                    </p>
                  </div>
                  <div className="w-16 h-16 flex-shrink-0 ml-4 relative z-10">
                    <img 
                      src={APP_LOGO} 
                      alt="Logo" 
                      className="w-full h-full object-contain"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                </div>

                <div className="mt-6 flex items-center gap-2 text-[#009739] font-semibold text-sm">
                  <Heart className="w-4 h-4 fill-[#009739]" />
                  <span>Resgatando raízes e valores</span>
                </div>
              </div>

              {/* Recent Students Preview */}
              {students.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between px-2">
                    <h3 className="text-sm font-bold text-slate-500 uppercase tracking-wider">Últimos Cadastros</h3>
                    <button onClick={() => setView('dashboard')} className="text-xs font-bold text-[#009739] hover:underline">Ver todos</button>
                  </div>
                  <div className="flex gap-3 overflow-x-auto pb-2 no-scrollbar">
                    {students.slice(0, 5).map((s: any) => (
                      <button
                        key={s.id}
                        onClick={() => {
                          setStudent(s);
                          setView('card');
                        }}
                        className="flex-shrink-0 w-16 text-center group"
                      >
                        <div className="w-16 h-16 rounded-2xl bg-white shadow-sm border border-slate-100 p-1 group-hover:border-[#009739] transition-all">
                          {s.photo ? (
                            <img src={s.photo} alt={s.name} className="w-full h-full object-cover rounded-xl" referrerPolicy="no-referrer" />
                          ) : (
                            <div className="w-full h-full bg-slate-50 flex items-center justify-center rounded-xl">
                              <User className="w-6 h-6 text-slate-300" />
                            </div>
                          )}
                        </div>
                        <p className="mt-1 text-[10px] font-bold text-slate-600 truncate w-full">{s.name.split(' ')[0]}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Action Grid */}
              <div className="grid grid-cols-2 gap-4">
                <button
                  onClick={() => setView('register')}
                  className="flex flex-col items-center justify-center p-6 bg-white rounded-3xl shadow-lg border border-slate-100 hover:border-[#009739] transition-all group"
                >
                  <div className="w-14 h-14 rounded-2xl bg-green-50 flex items-center justify-center text-[#009739] group-hover:bg-[#009739] group-hover:text-white transition-all">
                    <Plus className="w-8 h-8" />
                  </div>
                  <span className="mt-4 font-bold text-slate-700">Novo Aluno</span>
                </button>

                <button
                  onClick={() => setView('dashboard')}
                  className="flex flex-col items-center justify-center p-6 bg-white rounded-3xl shadow-lg border border-slate-100 hover:border-[#012169] transition-all group"
                >
                  <div className="w-14 h-14 rounded-2xl bg-blue-50 flex items-center justify-center text-[#012169] group-hover:bg-[#012169] group-hover:text-white transition-all">
                    <LayoutDashboard className="w-8 h-8" />
                  </div>
                  <span className="mt-4 font-bold text-slate-700">Painel</span>
                </button>

                <button
                  className="flex flex-col items-center justify-center p-6 bg-white rounded-3xl shadow-lg border border-slate-100 hover:border-[#FEDD00] transition-all group"
                >
                  <div className="w-14 h-14 rounded-2xl bg-yellow-50 flex items-center justify-center text-[#FEDD00] group-hover:bg-[#FEDD00] group-hover:text-white transition-all">
                    <Info className="w-8 h-8" />
                  </div>
                  <span className="mt-4 font-bold text-slate-700">Sobre</span>
                </button>

                <button
                  className="flex flex-col items-center justify-center p-6 bg-white rounded-3xl shadow-lg border border-slate-100 hover:border-slate-400 transition-all group"
                >
                  <div className="w-14 h-14 rounded-2xl bg-slate-50 flex items-center justify-center text-slate-400 group-hover:bg-slate-400 group-hover:text-white transition-all">
                    <Users className="w-8 h-8" />
                  </div>
                  <span className="mt-4 font-bold text-slate-700">Equipe</span>
                </button>
              </div>

              {/* Stats Section */}
              <div className="bg-[#012169] rounded-3xl p-6 text-white shadow-xl">
                <div className="flex justify-between items-center">
                  <div>
                    <p className="text-blue-200 text-xs font-bold uppercase tracking-wider">Impacto Social</p>
                    <p className="text-3xl font-bold mt-1">+150</p>
                    <p className="text-blue-100 text-sm">Alunos Ativos</p>
                  </div>
                  <div className="w-12 h-12 rounded-full bg-white/10 flex items-center justify-center">
                    <Award className="w-6 h-6 text-[#FEDD00]" />
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {view === 'register' && (
            <motion.div
              key="form"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-3xl shadow-xl p-6 border border-slate-100"
            >
              <h2 className="text-xl font-semibold mb-6 flex items-center gap-2 text-slate-800">
                <Plus className="w-5 h-5 text-[#009739]" />
                Novo Cadastro
              </h2>

              <form onSubmit={handleSubmit} className="space-y-5">
                {/* Photo Upload Section */}
                <div className="flex flex-col items-center mb-6">
                  <div 
                    onClick={() => fileInputRef.current?.click()}
                    className="w-28 h-28 rounded-2xl bg-slate-100 border-2 border-dashed border-slate-300 flex flex-col items-center justify-center cursor-pointer overflow-hidden hover:border-[#009739] transition-colors group"
                  >
                    {student.photo ? (
                      <img src={student.photo} alt="Preview" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                    ) : (
                      <>
                        <Camera className="w-8 h-8 text-slate-400 group-hover:text-[#009739]" />
                        <span className="text-[10px] text-slate-500 mt-1">Adicionar Foto</span>
                      </>
                    )}
                  </div>
                  <input 
                    type="file" 
                    ref={fileInputRef} 
                    onChange={handlePhotoUpload} 
                    accept="image/*" 
                    className="hidden" 
                  />
                </div>

                <div className="space-y-4">
                  <div className="relative">
                    <User className="absolute left-3 top-3 w-5 h-5 text-slate-400" />
                    <input
                      required
                      name="name"
                      value={student.name}
                      onChange={handleInputChange}
                      placeholder="Nome completo do aluno"
                      className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-[#009739] focus:border-transparent outline-none transition-all"
                    />
                  </div>

                  <div className="relative">
                    <Calendar className="absolute left-3 top-3 w-5 h-5 text-slate-400" />
                    <input
                      required
                      type="date"
                      name="birthDate"
                      value={student.birthDate}
                      onChange={handleInputChange}
                      className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-[#009739] focus:border-transparent outline-none transition-all"
                    />
                  </div>

                  <div className="relative">
                    <Users className="absolute left-3 top-3 w-5 h-5 text-slate-400" />
                    <input
                      required
                      name="responsibleName"
                      value={student.responsibleName}
                      onChange={handleInputChange}
                      placeholder="Nome do responsável"
                      className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-[#009739] focus:border-transparent outline-none transition-all"
                    />
                  </div>

                  <div className="relative">
                    <Phone className="absolute left-3 top-3 w-5 h-5 text-slate-400" />
                    <input
                      required
                      type="tel"
                      name="contactNumber"
                      value={student.contactNumber}
                      onChange={handleInputChange}
                      placeholder="Número para contato"
                      className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-[#009739] focus:border-transparent outline-none transition-all"
                    />
                  </div>

                  <div className="relative">
                    <Award className="absolute left-3 top-3 w-5 h-5 text-slate-400" />
                    <input
                      required
                      name="graduation"
                      value={student.graduation}
                      onChange={handleInputChange}
                      placeholder="Graduação (Ex: Faixa Branca)"
                      className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-[#009739] focus:border-transparent outline-none transition-all"
                    />
                  </div>

                  <div className="relative">
                    <BookOpen className="absolute left-3 top-3 w-5 h-5 text-slate-400" />
                    <input
                      required
                      name="educator"
                      value={student.educator}
                      onChange={handleInputChange}
                      placeholder="Nome do educador"
                      className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-[#009739] focus:border-transparent outline-none transition-all"
                    />
                  </div>

                  <div className="relative">
                    <ChevronRight className="absolute left-3 top-3 w-5 h-5 text-slate-400" />
                    <input
                      required
                      name="projectName"
                      value={student.projectName}
                      onChange={handleInputChange}
                      placeholder="Nome do projeto"
                      className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-[#009739] focus:border-transparent outline-none transition-all"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSaving}
                  className="w-full bg-[#009739] text-white font-bold py-4 rounded-xl shadow-lg shadow-green-200 hover:bg-[#007a2e] active:scale-[0.98] transition-all mt-4 flex items-center justify-center gap-2 disabled:opacity-70"
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      Salvando...
                    </>
                  ) : (
                    <>
                      <Download className="w-5 h-5" />
                      Salvar e Gerar Identificação
                    </>
                  )}
                </button>
              </form>
            </motion.div>
          )}

          {view === 'dashboard' && (
            <motion.div
              key="dashboard"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="space-y-4"
            >
              <div className="flex items-center justify-between px-2">
                <h2 className="text-xl font-bold text-slate-800">Alunos Cadastrados</h2>
                <span className="bg-green-100 text-[#009739] text-xs font-bold px-2 py-1 rounded-full">
                  {students.length} Total
                </span>
              </div>

              {students.length === 0 ? (
                <div className="bg-white rounded-3xl p-12 text-center border border-slate-100">
                  <Users className="w-12 h-12 text-slate-200 mx-auto mb-4" />
                  <p className="text-slate-400 font-medium">Nenhum aluno cadastrado ainda.</p>
                  <button
                    onClick={() => setView('register')}
                    className="mt-4 text-[#009739] font-bold text-sm hover:underline"
                  >
                    Cadastrar primeiro aluno
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {students.map((s: any) => (
                    <button
                      key={s.id}
                      onClick={() => {
                        setStudent(s);
                        setView('card');
                      }}
                      className="w-full bg-white p-4 rounded-2xl shadow-sm border border-slate-100 flex items-center gap-4 hover:border-[#009739] transition-all text-left"
                    >
                      <div className="w-12 h-12 rounded-full overflow-hidden bg-slate-100 flex-shrink-0">
                        {s.photo ? (
                          <img src={s.photo} alt={s.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <User className="w-6 h-6 text-slate-300" />
                          </div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-slate-800 truncate">{s.name}</p>
                        <p className="text-xs text-slate-500 truncate">{s.graduation}</p>
                      </div>
                      <ChevronRight className="w-5 h-5 text-slate-300" />
                    </button>
                  ))}
                </div>
              )}
            </motion.div>
          )}

          {view === 'card' && (
            <motion.div
              key="card"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              className="space-y-6"
            >
              {/* Profile Card */}
              <div className="bg-white rounded-[2rem] shadow-2xl overflow-hidden border border-slate-100">
                {/* Card Header */}
                <div className="bg-gradient-to-r from-[#009739] to-[#007a2e] p-6 text-white text-center relative">
                  <div className="absolute top-0 right-0 w-24 h-24 bg-[#FEDD00] opacity-10 rounded-full -mr-10 -mt-10"></div>
                  <h3 className="text-lg font-bold uppercase tracking-widest opacity-90">Cartão do Aluno</h3>
                  <p className="text-xs text-[#FEDD00] font-medium">{student.projectName}</p>
                </div>

                <div className="p-8 flex flex-col items-center">
                  {/* Photo */}
                  <div className="w-32 h-32 rounded-full border-4 border-[#FEDD00] p-1 bg-white -mt-20 shadow-xl overflow-hidden relative z-10">
                    {student.photo ? (
                      <img src={student.photo} alt="Student" className="w-full h-full object-cover rounded-full" referrerPolicy="no-referrer" />
                    ) : (
                      <div className="w-full h-full bg-slate-100 flex items-center justify-center rounded-full">
                        <User className="w-12 h-12 text-slate-300" />
                      </div>
                    )}
                  </div>

                  <h2 className="text-2xl font-bold text-slate-800 mt-4 text-center">{student.name}</h2>
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-blue-50 text-[#012169] rounded-full text-xs font-bold mt-2 border border-blue-100">
                    <Award className="w-3 h-3" />
                    {student.graduation}
                  </div>

                  <div className="w-full mt-8 grid grid-cols-1 gap-4">
                    <div className="flex items-center gap-4 p-3 bg-slate-50 rounded-2xl border border-slate-100">
                      <div className="w-10 h-10 rounded-xl bg-white shadow-sm flex items-center justify-center text-[#009739]">
                        <Calendar className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">Nascimento</p>
                        <p className="text-sm font-semibold text-slate-700">{new Date(student.birthDate).toLocaleDateString('pt-BR')}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 p-3 bg-slate-50 rounded-2xl border border-slate-100">
                      <div className="w-10 h-10 rounded-xl bg-white shadow-sm flex items-center justify-center text-[#012169]">
                        <Users className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">Responsável</p>
                        <p className="text-sm font-semibold text-slate-700">{student.responsibleName}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 p-3 bg-slate-50 rounded-2xl border border-slate-100">
                      <div className="w-10 h-10 rounded-xl bg-white shadow-sm flex items-center justify-center text-[#009739]">
                        <Phone className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">Contato</p>
                        <p className="text-sm font-semibold text-slate-700">{student.contactNumber}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 p-3 bg-slate-50 rounded-2xl border border-slate-100">
                      <div className="w-10 h-10 rounded-xl bg-white shadow-sm flex items-center justify-center text-[#FEDD00]">
                        <BookOpen className="w-5 h-5 fill-[#FEDD00]/20" />
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">Educador</p>
                        <p className="text-sm font-semibold text-slate-700">{student.educator}</p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Card Footer */}
                <div className="bg-slate-50 p-4 border-t border-slate-100 flex justify-between items-center">
                  <div className="flex gap-1">
                    <div className="w-3 h-3 rounded-full bg-[#009739]"></div>
                    <div className="w-3 h-3 rounded-full bg-[#FEDD00]"></div>
                    <div className="w-3 h-3 rounded-full bg-[#012169]"></div>
                  </div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter">ID: {student.id?.slice(-8) || 'NOVO'}</span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={() => setView('dashboard')}
                  className="bg-white text-slate-700 font-bold py-4 rounded-2xl shadow-lg border border-slate-200 flex items-center justify-center gap-2 hover:bg-slate-50 transition-all"
                >
                  <LayoutDashboard className="w-5 h-5" />
                  Ver Painel
                </button>
                <button
                  onClick={resetForm}
                  className="bg-[#009739] text-white font-bold py-4 rounded-2xl shadow-lg shadow-green-200 hover:bg-[#007a2e] flex items-center justify-center gap-2 transition-all"
                >
                  <Plus className="w-5 h-5" />
                  Novo Aluno
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Footer Branding */}
      <footer className="mt-12 text-center text-slate-400 text-xs px-6">
        <p>© 2026 {student.projectName || 'Renascer dos Palmares'}</p>
        <p className="mt-1 italic">Transformando vidas através da educação e esporte.</p>
      </footer>
    </div>
  );
}
