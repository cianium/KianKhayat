import {siteLanguage} from './sites';

const metadata = {
  en: {
    name: 'Kian Khayat', locale: 'en_US',
    home: ['Kian Khayat | Software Developer & Portfolio', 'Explore Kian Khayat’s software projects, live demos, technical skills, certificates and articles on AI, programming and independent learning.'],
    work: ['Software Projects & Live Demos | Kian Khayat', 'Browse Kian Khayat’s software portfolio with source repositories, live demos, frameworks, technology stacks and project documentation.'],
    certificates: ['Certificates | Kian Khayat', 'Explore Kian Khayat’s programming, web development, Linux and language certificates.'],
    articles: ['Articles | Kian Khayat', 'Read Kian Khayat\'s articles on programming, artificial intelligence, learning German, discipline, and building in public.'],
    contact: ['Contact | Kian Khayat', 'Contact Kian Khayat about collaboration, mentorship, or software projects. Find the contact form, email address, and social profiles.'],
    privacy: ['Privacy Policy | Kian Khayat', 'Privacy information for Kian Khayat\'s personal website, including contact form data, third-party links, and your rights.'],
    '404': ['Page Not Found | Kian Khayat', 'The requested page could not be found. Return to Kian Khayat\'s homepage or contact page.'],
  },
  de: {
    name: 'Kian Khayat', locale: 'de_DE',
    home: ['Kian Khayat | Softwareentwicklung & Portfolio', 'Entdecke Kian Khayats Softwareprojekte, Live-Demos, technische Fähigkeiten, Zertifikate und Artikel über KI, Programmierung und selbstständiges Lernen.'],
    work: ['Softwareprojekte & Live-Demos | Kian Khayat', 'Softwareportfolio von Kian Khayat mit Quellcode, Live-Demos, Frameworks, Technologien und Projektdokumentation.'],
    certificates: ['Zertifikate | Kian Khayat', 'Entdecke die Zertifikate von Kian Khayat in Programmierung, Webentwicklung, Linux und Deutsch.'],
    articles: ['Artikel | Kian Khayat', 'Artikel von Kian Khayat über Programmierung, künstliche Intelligenz, Deutschlernen, Disziplin und öffentlich dokumentierte Projekte.'],
    contact: ['Kontakt | Kian Khayat', 'Kontaktiere Kian Khayat für Zusammenarbeit, Mentoring oder Softwareprojekte. Hier findest du das Kontaktformular, die E-Mail-Adresse und soziale Profile.'],
    privacy: ['Datenschutz | Kian Khayat', 'Datenschutzinformationen zur persönlichen Website von Kian Khayat: Kontaktformulardaten, externe Links und deine Rechte.'],
    '404': ['Seite nicht gefunden | Kian Khayat', 'Die gesuchte Seite wurde nicht gefunden. Zurück zur Startseite oder zur Kontaktseite von Kian Khayat.'],
  },
  fa: {
    name: 'کیان خیاط', locale: 'fa_IR',
    home: ['کیان خیاط | توسعه‌دهنده نرم‌افزار و نمونه‌کارها', 'با پروژه‌های نرم‌افزاری، دموهای زنده، مهارت‌ها، مدارک و مقاله‌های کیان خیاط درباره هوش مصنوعی، برنامه‌نویسی و یادگیری مستقل آشنا شوید.'],
    work: ['پروژه‌های نرم‌افزاری و دموهای زنده | کیان خیاط', 'نمونه‌کارهای نرم‌افزاری کیان خیاط با کد منبع، دموهای زنده، چارچوب‌های توسعه، فناوری‌ها و مستندات پروژه.'],
    certificates: ['مدارک | کیان خیاط', 'مدارک کیان خیاط در برنامه‌نویسی، توسعهٔ وب، لینوکس و زبان آلمانی را ببینید.'],
    articles: ['مقاله‌ها | کیان خیاط', 'نوشته‌های کیان خیاط دربارهٔ برنامه‌نویسی، هوش مصنوعی، یادگیری زبان آلمانی، انضباط فردی و به‌اشتراک‌گذاری مسیر ساخت پروژه‌ها.'],
    contact: ['تماس با کیان خیاط', 'برای همکاری، راهنمایی یا گفت‌وگو دربارهٔ پروژه‌های نرم‌افزاری با کیان خیاط در تماس باشید. فرم تماس، نشانی ایمیل و شبکه‌های اجتماعی.'],
    privacy: ['حریم خصوصی | کیان خیاط', 'اطلاعات حریم خصوصی وب‌سایت شخصی کیان خیاط، شامل داده‌های فرم تماس، پیوندهای بیرونی و حقوق شما.'],
    '404': ['صفحه پیدا نشد | کیان خیاط', 'صفحهٔ درخواستی پیدا نشد. به صفحهٔ اصلی یا صفحهٔ تماس کیان خیاط برگردید.'],
  },
};
export type Page = 'home' | 'work' | 'certificates' | 'articles' | 'contact' | 'privacy' | '404';
export const seo = metadata[siteLanguage];
