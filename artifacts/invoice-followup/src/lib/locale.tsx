import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { dynamicHindiMessages } from './locale-dynamic-extra';
import { extraHindiMessages } from './locale-extra';

export type Locale = 'en' | 'hi';
type Messages = Record<string, string>;

const messages: Record<Locale, Messages> = {
  en: {},
  hi: {
    'Sign in': 'साइन इन', 'Start': 'शुरू करें', 'Sponsors': 'प्रायोजक',
    'A desk for your next step': 'आपके अगले कदम के लिए एक डेस्क',
    'Welcome back to your desk.': 'अपने डेस्क पर फिर से आपका स्वागत है।',
    'Make follow-up feel lighter.': 'फ़ॉलो-अप को आसान बनाएं।',
    'Back to the overview': 'मुख्य पृष्ठ पर लौटें',
    'Your workspace': 'आपका कार्यक्षेत्र', 'Overview': 'अवलोकन', 'Business': 'व्यवसाय',
    'Supervisor & Boss': 'सुपरवाइज़र और बॉस', 'Invoices': 'इनवॉइस',
    'Call schedule': 'कॉल शेड्यूल', 'Welcome messages': 'स्वागत संदेश',
    'Social inquiries': 'सोशल पूछताछ', 'AI Companion': 'AI साथी', 'API & keys': 'API और कुंजियाँ',
    'Settings': 'सेटिंग्स', 'WhatsApp, when ready': 'WhatsApp, तैयार होने पर',
    'Reminders wait for your schedule and approved setup.': 'रिमाइंडर आपके शेड्यूल और स्वीकृत सेटअप की प्रतीक्षा करते हैं।',
    'View readiness': 'तैयारी देखें', 'Your account': 'आपका खाता', 'Owner workspace': 'मालिक का कार्यक्षेत्र',
    'Turn off AI and sign out': 'AI बंद करें और साइन आउट करें',
    'Turning AI off…': 'AI बंद हो रहा है…', 'Owner desk': 'मालिक का डेस्क',
    'Your workspace is private': 'आपका कार्यक्षेत्र निजी है', 'Add invoice': 'इनवॉइस जोड़ें',
    'Add': 'जोड़ें', 'Back to': 'वापस जाएँ:', 'Close workspace menu': 'कार्यस्थान मेनू बंद करें',
    'Open workspace menu': 'कार्यस्थान मेनू खोलें', 'Workspace navigation': 'कार्यस्थान नेविगेशन',
    'We couldn’t load your desk': 'आपका डेस्क लोड नहीं हो सका',
    'Your records are safe. Try again in a moment.': 'आपके रिकॉर्ड सुरक्षित हैं। कुछ देर बाद फिर कोशिश करें।',
    'Try again': 'फिर कोशिश करें', 'A clean slate, for now.': 'अभी के लिए एक नई शुरुआत।',
    'Add your first invoice when one lands. Paper, a call, a message — all welcome.': 'पहला इनवॉइस मिलते ही जोड़ें। कागज़, कॉल या संदेश—सब ठीक है।',
    'Add an invoice': 'इनवॉइस जोड़ें', 'Manual entry': 'मैन्युअल प्रविष्टि',
    'Paper': 'कागज़', 'Phone': 'फ़ोन', 'Draft': 'ड्राफ़्ट', 'Approved': 'स्वीकृत',
    'Owner reported paid': 'मालिक ने भुगतान की सूचना दी', 'Cancelled': 'रद्द',
    'Reminder set': 'रिमाइंडर सेट', 'Awaiting setup': 'सेटअप की प्रतीक्षा',
    'Sent · waiting for WhatsApp': 'भेजा गया · WhatsApp की प्रतीक्षा',
    'Delivered': 'डिलीवर हुआ', 'Read · blue ticks': 'पढ़ा गया · नीले टिक',
    'Delivery failed': 'डिलीवरी विफल', 'Sent · waiting for status': 'भेजा गया · स्थिति की प्रतीक्षा',
    'Demo · ': 'डेमो · ', 'Not set': 'सेट नहीं', 'Not recorded': 'दर्ज नहीं',
    'Temporary page error': 'अस्थायी पेज त्रुटि', 'This page couldn’t load': 'यह पेज लोड नहीं हो सका',
    'This is an unexpected loading error, not a “Coming soon” notice. Retry, go back, or return to the overview. If an action was in progress, check its status before repeating it.': 'यह अनपेक्षित लोडिंग त्रुटि है, “जल्द आ रहा है” सूचना नहीं। फिर कोशिश करें, वापस जाएँ या मुख्य पृष्ठ पर लौटें। यदि कोई कार्रवाई चल रही थी, तो दोहराने से पहले उसकी स्थिति जाँचें।',
    'Go back': 'वापस जाएँ', 'Return to overview': 'मुख्य पृष्ठ पर लौटें',
    'Page unavailable': 'पेज उपलब्ध नहीं', 'We couldn’t find this page': 'यह पेज नहीं मिला',
    'This address may be out of date, or the section may still be coming soon.': 'यह पता पुराना हो सकता है या यह अनुभाग अभी उपलब्ध न हो।',
    'Install': 'इंस्टॉल करें', 'Close install instructions': 'इंस्टॉल निर्देश बंद करें',
    'Open your browser menu and choose “Install app” or “Add to Home Screen.”': 'ब्राउज़र मेनू खोलें और “ऐप इंस्टॉल करें” या “होम स्क्रीन पर जोड़ें” चुनें।',
    'Business analytics': 'व्यवसाय विश्लेषण', 'AI request caps, production and turnover': 'AI अनुरोध सीमा, उत्पादन और कारोबार',
    'Illustrative demo': 'उदाहरण डेमो', 'AI daily requests': 'दैनिक AI अनुरोध',
    'per IST calendar day: allowance / hard stop': 'IST कैलेंडर दिन: सीमा / अधिकतम सीमा',
    'Production': 'उत्पादन', 'of the sample target': 'उदाहरण लक्ष्य का',
    'Turnover': 'कारोबार', 'sample change vs. prior period': 'पिछली अवधि के मुकाबले उदाहरण बदलाव',
    'The AI bar shows the configured per-owner IST-day request allowance against its hard stop, not live usage or token consumption. Production and turnover figures are illustrative, not live business results or proof that AI caused a change.': 'AI बार मालिक के लिए तय IST-दिन अनुरोध सीमा और अधिकतम सीमा दिखाता है, लाइव उपयोग या टोकन खपत नहीं। उत्पादन और कारोबार के आँकड़े उदाहरण हैं, लाइव परिणाम या AI के प्रभाव का प्रमाण नहीं।',
    'Demo simulation — no call or video is connected': 'डेमो सिमुलेशन — कोई कॉल या वीडियो कनेक्ट नहीं है',
    'Twilio call demo · SaaS preview': 'Twilio कॉल डेमो · SaaS पूर्वावलोकन',
    'Try the controls in a local-only demo. No device or network access is used.': 'केवल स्थानीय डेमो में नियंत्रण आज़माएँ। डिवाइस या नेटवर्क का उपयोग नहीं होता।',
    'Demo active': 'डेमो चालू', 'Demo ended': 'डेमो समाप्त', 'Ready for demo': 'डेमो के लिए तैयार',
    'Choose a demo': 'डेमो चुनें', 'Call demo type': 'कॉल डेमो प्रकार',
    'Demo number': 'डेमो नंबर', 'Enter a phone number': 'फ़ोन नंबर दर्ज करें',
    'Use manager number': 'मैनेजर का नंबर उपयोग करें',
    'This number is displayed for the demo only. No dialing occurs.': 'यह नंबर केवल डेमो में दिखेगा। कॉल नहीं की जाएगी।',
    'Muted': 'म्यूट', 'Mute': 'म्यूट करें', 'Speaker on': 'स्पीकर चालू',
    'Speaker off': 'स्पीकर बंद', 'Camera on': 'कैमरा चालू', 'Camera off': 'कैमरा बंद',
    'End demo': 'डेमो समाप्त करें', 'Start demo again': 'डेमो फिर शुरू करें',
    'Start phone demo': 'फ़ोन डेमो शुरू करें', 'Start video demo': 'वीडियो डेमो शुरू करें',
    'Browser video demo': 'ब्राउज़र वीडियो डेमो', 'Camera paused in demo': 'डेमो में कैमरा रुका हुआ',
    'Phone audio demo': 'फ़ोन ऑडियो डेमो', 'Add a number to begin': 'शुरू करने के लिए नंबर जोड़ें',
    'Local demo session active': 'स्थानीय डेमो सत्र चालू',
    'Live Twilio calls unavailable': 'लाइव Twilio कॉल उपलब्ध नहीं',
    'Checking provider readiness…': 'प्रदाता की तैयारी जाँची जा रही है…',
    'Provider readiness could not be checked.': 'प्रदाता की तैयारी जाँची नहीं जा सकी।',
    'Each SaaS customer can configure a provider later. These demos never contact Twilio.': 'हर SaaS ग्राहक बाद में प्रदाता कॉन्फ़िगर कर सकता है। ये डेमो कभी Twilio से संपर्क नहीं करते।',
    'Private to your workspace': 'केवल आपके कार्यक्षेत्र के लिए',
    'Loading your products…': 'आपके उत्पाद लोड हो रहे हैं…',
    'No products saved yet. Product details are not inferred from public web pages.': 'अभी कोई उत्पाद सहेजा नहीं गया। उत्पाद विवरण सार्वजनिक वेब पेजों से नहीं लिए जाते।',
    'Saving…': 'सहेजा जा रहा है…', 'Save product': 'उत्पाद सहेजें',
    'Add product': 'उत्पाद जोड़ें', 'Cancel edit': 'संपादन रद्द करें',
    'Product saved.': 'उत्पाद सहेजा गया।', 'Indexed': 'इंडेक्स किया गया',
    'Not indexed': 'इंडेक्स नहीं किया गया', 'No optional details': 'वैकल्पिक विवरण नहीं',
    'Private owner catalog': 'मालिक की निजी सूची', 'Products and printed tape': 'उत्पाद और प्रिंटेड टेप',
    'Product name': 'उत्पाद का नाम', 'Category': 'श्रेणी', 'Size or specification': 'आकार या विनिर्देश',
    'Material': 'सामग्री', 'Price or MOQ': 'कीमत या न्यूनतम मात्रा', 'Notes': 'नोट्स',
    'Edit': 'संपादित करें', 'Remove': 'हटाएँ', 'Name': 'नाम', 'Loading': 'लोड हो रहा है',
    'Loading private API settings…': 'निजी API सेटिंग्स लोड हो रही हैं…',
    'Back to Owner': 'मालिक पर वापस जाएँ', 'API settings': 'API सेटिंग्स',
    'Create API password': 'API पासवर्ड बनाएँ', 'Unlock': 'अनलॉक करें',
    'Checking…': 'जाँच हो रही है…', 'Update password': 'पासवर्ड अपडेट करें',
    'Lock now': 'अभी लॉक करें', 'Save AI PIN': 'AI PIN सहेजें',
    'Save SIE key': 'SIE कुंजी सहेजें', 'Save WhatsApp credentials': 'WhatsApp क्रेडेंशियल सहेजें',
    'Remove WhatsApp credentials': 'WhatsApp क्रेडेंशियल हटाएँ',
    'Verify and connect bot': 'बॉट सत्यापित कर कनेक्ट करें',
    'Settings unlocked': 'सेटिंग्स अनलॉक हैं', 'Connected': 'कनेक्टेड',
    'Not configured': 'कॉन्फ़िगर नहीं', 'Not connected': 'कनेक्ट नहीं',
    'AI PIN is set': 'AI PIN सेट है', 'AI PIN is not set': 'AI PIN सेट नहीं है',
    'Key saved privately': 'कुंजी निजी रूप से सहेजी गई', 'No SIE key saved': 'कोई SIE कुंजी सहेजी नहीं',
    'On · turn off': 'चालू · बंद करें', 'Off': 'बंद',
    'This section could not load': 'यह अनुभाग लोड नहीं हो सका',
    'Your saved records have not been changed. Try again.': 'आपके सहेजे रिकॉर्ड नहीं बदले हैं। फिर कोशिश करें।',
    'Retry': 'पुनः प्रयास', 'Save': 'सहेजें', 'Cancel': 'रद्द करें',
    'Close': 'बंद करें', 'Confirm': 'पुष्टि करें', 'Reject': 'अस्वीकार करें',
    'No report text received yet.': 'अभी रिपोर्ट का पाठ प्राप्त नहीं हुआ।',
    'Human review': 'मानवीय समीक्षा', 'Manager report': 'मैनेजर की रिपोर्ट',
    'Review question': 'समीक्षा प्रश्न', 'Log a manual call': 'मैन्युअल कॉल दर्ज करें',
    'Close report': 'रिपोर्ट बंद करें', 'Call contact': 'संपर्क को कॉल करें',
    'Record outcome': 'परिणाम दर्ज करें', 'Approve request': 'अनुरोध स्वीकृत करें',
    'Cancel task': 'कार्य रद्द करें', 'What happened?': 'क्या हुआ?',
    'Business departments and AI control': 'व्यवसाय विभाग और AI नियंत्रण',
    'Open the Business owner dashboard': 'व्यवसाय मालिक का डैशबोर्ड खोलें',
    'Sign in to control business AI': 'व्यवसाय AI नियंत्रित करने के लिए साइन इन करें',
    'Turn all AI features off': 'सभी AI सुविधाएँ बंद करें',
    'Turn all AI features on': 'सभी AI सुविधाएँ चालू करें',
    'Saving': 'सहेजा जा रहा है', 'ON': 'चालू', 'OFF': 'बंद',
    'Sign in to choose': 'चुनने के लिए साइन इन करें', 'All AI features': 'सभी AI सुविधाएँ',
    'Time left': 'शेष समय', 'AI window off': 'AI विंडो बंद',
    'Total used': 'कुल उपयोग', 'SIE requests': 'SIE अनुरोध', 'midnight IST': 'आधी रात IST',
    'backup stop': 'बैकअप सीमा', 'API settings & PIN': 'API सेटिंग्स और PIN',
    'Business departments': 'व्यवसाय विभाग', 'Owner': 'मालिक', 'Finance': 'वित्त',
    'Marketing': 'मार्केटिंग', 'HR': 'मानव संसाधन', 'Calling': 'कॉलिंग',
    'Sales': 'बिक्री', 'Scrap': 'स्क्रैप', 'Supervisor AI': 'सुपरवाइज़र AI',
    'Boss AI': 'बॉस AI', 'Department report': 'विभागीय रिपोर्ट',
    'Private business desk': 'निजी व्यवसाय डेस्क', 'Gated report reviews': 'नियंत्रित रिपोर्ट समीक्षाएँ',
    'Saved review escalations': 'सहेजे गए समीक्षा एस्केलेशन', 'Manager': 'मैनेजर',
    'Business pulse': 'व्यवसाय की स्थिति', 'Private operations desk': 'निजी संचालन डेस्क',
    'Daily report delivery': 'दैनिक रिपोर्ट डिलीवरी', 'Ready': 'तैयार', 'Paused': 'रुका हुआ',
    'Shared WhatsApp setup lives in Settings': 'साझा WhatsApp सेटअप सेटिंग्स में है',
    'Still needed:': 'अभी आवश्यक:',
    'Requests run at 10:00 and reminders at 10:15 IST on the server. A queued or paused request is not a sent message.': 'सर्वर पर अनुरोध 10:00 बजे और रिमाइंडर 10:15 IST पर चलते हैं। कतार में या रुका हुआ अनुरोध भेजा गया संदेश नहीं है।',
    'Update manager': 'मैनेजर अपडेट करें', 'Add a manager': 'मैनेजर जोड़ें',
    'Only register someone who agreed to receive these WhatsApp reports.': 'केवल उसी व्यक्ति को जोड़ें जिसने WhatsApp रिपोर्ट पाने की सहमति दी हो।',
    'Manager name': 'मैनेजर का नाम', 'Role': 'भूमिका', 'WhatsApp number': 'WhatsApp नंबर',
    'I confirm this manager explicitly opted in to receiving daily WhatsApp report requests.': 'मैं पुष्टि करता/करती हूँ कि मैनेजर ने दैनिक WhatsApp रिपोर्ट अनुरोध पाने की स्पष्ट सहमति दी है।',
    'When permission was given': 'अनुमति कब दी गई', 'Permission evidence': 'अनुमति का प्रमाण',
    'For example: agreed in person on 12 June.': 'उदाहरण: 12 जून को व्यक्तिगत रूप से सहमति दी।',
    'Add the manager details and record their WhatsApp opt-in before saving.': 'सहेजने से पहले मैनेजर का विवरण और WhatsApp सहमति दर्ज करें।',
    'Save manager': 'मैनेजर सहेजें', 'Add manager': 'मैनेजर जोड़ें',
    'Inactive': 'निष्क्रिय', 'Opt-in recorded': 'सहमति दर्ज', 'No opt-in': 'सहमति नहीं',
    'Edit details': 'विवरण संपादित करें', 'Updating…': 'अपडेट हो रहा है…', 'Deactivate': 'निष्क्रिय करें',
    'Reports are available for owner review': 'रिपोर्ट मालिक की समीक्षा के लिए उपलब्ध हैं',
    'Needs owner input · reports are missing or not received': 'मालिक की जानकारी आवश्यक · रिपोर्ट गायब हैं या प्राप्त नहीं हुईं',
    'AI master switch': 'AI मुख्य स्विच', 'Business SIE analysis': 'व्यवसाय SIE विश्लेषण',
    'No SIE request slots used on this IST date.': 'इस IST तारीख़ पर कोई SIE अनुरोध उपयोग नहीं हुआ।',
    'SIE requests today': 'आज के SIE अनुरोध',
    'Business reports could not be loaded. Try again before starting a review.': 'व्यवसाय रिपोर्ट लोड नहीं हो सकीं। समीक्षा शुरू करने से पहले फिर कोशिश करें।',
    'Owner AI status could not be verified. No AI request can be started.': 'मालिक AI स्थिति सत्यापित नहीं हो सकी। AI अनुरोध शुरू नहीं किया जा सकता।',
    'Ask about your business workflow': 'अपने व्यवसाय कार्यप्रवाह के बारे में पूछें',
    'Fixed': 'स्थिर',
    'Saving mode': 'सहेजने का मोड',
    'Fixed / Saving answer mode': 'स्थिर / सहेजने का उत्तर मोड',
    "Fixed returns an exact saved sentence for this owner and unchanged guidance, or a ready fallback—no SIE call and no guessing. Saving runs the already approved three-request SIE pipeline, then immediately stores the exact answer with its number in this owner's table. If the answer cannot be saved, only the ready fallback is shown. The table is private to this owner; saved entries do not expire.": 'स्थिर मोड इस मालिक और अपरिवर्तित मार्गदर्शन के लिए बिल्कुल सहेजा वाक्य लौटाता है, या तैयार वैकल्पिक वाक्य दिखाता है—SIE कॉल या अनुमान नहीं। सहेजने के मोड में पहले से स्वीकृत तीन-अनुरोध SIE प्रक्रिया चलती है और सटीक उत्तर उसके नंबर के साथ तुरंत इस मालिक की तालिका में सहेजा जाता है। उत्तर सहेजा न जा सके तो केवल तैयार वैकल्पिक वाक्य दिखता है। तालिका केवल इस मालिक के लिए निजी है; प्रविष्टियाँ समाप्त नहीं होतीं।',
    "Fixed checks only this owner's saved table for an exact question and unchanged source set. A miss returns the ready fallback without calling SIE.": 'स्थिर मोड केवल इस मालिक की तालिका में ठीक उसी प्रश्न और अपरिवर्तित स्रोतों का उत्तर खोजता है। उत्तर न मिले तो SIE को कॉल किए बिना तैयार वैकल्पिक वाक्य दिखता है।',
    'I approve three SIE requests. Encode receives my question, up to two matching private Q&As, and any uncached workflow chunks; Score receives the matched workflow, Q&A, or my indexed product chunks; Generate receives the top three. My question and private Q&A vectors are not stored. The exact generated answer will be saved privately for this owner. No manager reports are sent.': 'मैं तीन SIE अनुरोधों को स्वीकृति देता/देती हूँ। Encode को मेरा प्रश्न, अधिकतम दो मेल खाते निजी प्रश्न-उत्तर और कैश में न मौजूद कार्यप्रवाह चंक मिलेंगे; Score को मेल खाते कार्यप्रवाह, प्रश्न-उत्तर या मेरे इंडेक्स किए उत्पाद चंक मिलेंगे; Generate को शीर्ष तीन मिलेंगे। मेरा प्रश्न और निजी प्रश्न-उत्तर वेक्टर सहेजे नहीं जाते। सटीक बना हुआ उत्तर इस मालिक के लिए निजी रूप से सहेजा जाएगा। मैनेजर रिपोर्ट नहीं भेजी जातीं।',
    'Saving needs three available SIE requests and both owner AI switches enabled.': 'सहेजने के लिए तीन उपलब्ध SIE अनुरोध और मालिक के दोनों AI स्विच चालू होने चाहिए।',
    'Fixed / Saving study table': 'स्थिर / सहेजने की अध्ययन तालिका',
    'Private to this owner · {count} recent entries shown · numbered sentences are stored exactly': 'केवल इस मालिक के लिए निजी · हाल की {count} प्रविष्टियाँ दिखाई गईं · नंबर वाले वाक्य ज्यों के त्यों सहेजे जाते हैं',
    'No answers have been saved yet. Choose Saving and approve an SIE request to create the first entry.': 'अभी कोई उत्तर सहेजा नहीं गया। पहली प्रविष्टि बनाने के लिए सहेजने का मोड चुनें और SIE अनुरोध स्वीकृत करें।',
    'Exact saved sentence': 'सहेजा गया सटीक वाक्य',
    'Answer #{id} · {status}': 'उत्तर #{id} · {status}',
    'saved': 'सहेजा गया',
    'fixed lookup': 'स्थिर तालिका मिलान',
    'Ready fallback · not saved': 'तैयार वैकल्पिक वाक्य · सहेजा नहीं गया',
    'Answer': 'उत्तर',
    'Fixed {status} · no SIE request': 'स्थिर {status} · कोई SIE अनुरोध नहीं',
    'table match': 'तालिका में मिला',
    'fallback': 'वैकल्पिक उत्तर',
    'Was this answer OK?': 'क्या यह उत्तर ठीक है?',
    'Previously marked {status}. Choose again to close this answer.': 'पहले {status} चुना गया था। इस उत्तर को बंद करने के लिए फिर चुनें।',
    'Saving review…': 'समीक्षा सहेजी जा रही है…',
    'Choose OK or Not OK to close this answer. Until then, the answer and its review buttons stay here.': 'उत्तर बंद करने के लिए ठीक या ठीक नहीं चुनें। तब तक उत्तर और समीक्षा बटन यहीं रहेंगे।',
    'OK': 'ठीक',
    'Not OK': 'ठीक नहीं',
    'Review': 'समीक्षा',
    'Needs review': 'समीक्षा आवश्यक',
    'Cumulative DP savings vs Fixed': 'फिक्स्ड की तुलना में कुल DP बचत',
    'Approx. output-token equivalent': 'अनुमानित आउटपुट-टोकन समतुल्य',
    'SAVING ON': 'सेविंग चालू',
    'FIXED · SAVING OFF': 'फिक्स्ड · सेविंग बंद',
    'answer bytes saved': 'आंसर बाइट बचाए',
    'DP code reuses': 'DP कोड पुनः उपयोग',
    'SIE requests skipped': 'SIE अनुरोध छोड़े',
    'answers auto-saved to DP': 'DP में स्वतः सहेजे उत्तर',
    'Bytes compare each reused numeric code with its exact Fixed sentence. Token equivalent is an estimate (bytes ÷ 4), not provider-reported billing. First-time seeds are not counted.': 'बाइट हर पुनः उपयोग किए गए कोड की फिक्स्ड वाक्य से तुलना करते हैं। टोकन समतुल्य अनुमान है (बाइट ÷ 4), प्रदाता द्वारा रिपोर्ट किया गया बिल नहीं। पहली बार के उत्तर शामिल नहीं हैं।',
    'Checking saved answers…': 'सहेजे उत्तर जाँच रहे हैं…',
    'Generate and save · 3 calls': 'बनाएँ और सहेजें · 3 कॉल',
    'Use Fixed answer': 'स्थिर उत्तर उपयोग करें',
    'Local retrieval · owner-triggered answer': 'स्थानीय खोज · मालिक द्वारा शुरू किया गया उत्तर',
    'Your question': 'आपका प्रश्न', 'Searching locally…': 'स्थानीय रूप से खोज रहे हैं…',
    'Find local guidance': 'स्थानीय मार्गदर्शन खोजें', 'No SIE call or credit for local search.': 'स्थानीय खोज में कोई SIE कॉल या क्रेडिट नहीं लगता।',
    'Your private approved Q&A': 'आपके निजी स्वीकृत प्रश्न-उत्तर',
    'Ask with SIE · 3 calls': 'SIE से पूछें · 3 कॉल',
    'Running SIE pipeline…': 'SIE प्रक्रिया चल रही है…',
    'Supervisor and Boss': 'सुपरवाइज़र और बॉस',
    'Supervisor reviews reports first. Boss is called only for a cited negative finding that needs intervention. The owner makes every decision.': 'सुपरवाइज़र पहले रिपोर्ट की समीक्षा करता है। हस्तक्षेप की ज़रूरत वाले प्रमाणित नकारात्मक निष्कर्ष पर ही बॉस शामिल होता है। हर निर्णय मालिक लेता है।',
    'Report date in India': 'भारत में रिपोर्ट की तारीख़',
    'Supervisor reviews': 'सुपरवाइज़र समीक्षाएँ', 'Boss reviews': 'बॉस समीक्षाएँ',
    'Owner question pipeline': 'मालिक प्रश्न प्रक्रिया', 'Three calls per question · ': 'प्रति प्रश्न तीन कॉल · ',
    'Backup stop': 'बैकअप सीमा', 'SIE model': 'SIE मॉडल',
    'The review could not be completed. No message was sent.': 'समीक्षा पूरी नहीं हो सकी। कोई संदेश नहीं भेजा गया।',
    'Turn on Business AI with your owner PIN, then enable SIE report analysis.': 'अपने मालिक PIN से व्यवसाय AI चालू करें, फिर SIE रिपोर्ट विश्लेषण सक्षम करें।',
    'Confirm that you reviewed the report. Supervisor uses one SIE request; Boss may use one more.': 'पुष्टि करें कि आपने रिपोर्ट देखी है। सुपरवाइज़र एक SIE अनुरोध और बॉस एक अतिरिक्त अनुरोध उपयोग कर सकता है।',
    'Select one received report for this short review.': 'इस संक्षिप्त समीक्षा के लिए एक प्राप्त रिपोर्ट चुनें।',
    'Read aloud is not available in this browser.': 'इस ब्राउज़र में ज़ोर से पढ़ने की सुविधा उपलब्ध नहीं है।',
    'Preview local guidance and confirm the three-request SIE pipeline before continuing.': 'आगे बढ़ने से पहले स्थानीय मार्गदर्शन देखें और तीन-अनुरोध SIE प्रक्रिया की पुष्टि करें।',
    'This SIE RAG answer needs three remaining requests. No provider request was sent.': 'इस SIE RAG उत्तर के लिए तीन शेष अनुरोध चाहिए। प्रदाता को कोई अनुरोध नहीं भेजा गया।',
    'The local knowledge answer could not be completed.': 'स्थानीय ज्ञान उत्तर पूरा नहीं हो सका।',
    'The approved Q&A could not be saved.': 'स्वीकृत प्रश्न-उत्तर सहेजा नहीं जा सका।',
    'Saved to your private Q&A set. No SIE request was made.': 'आपके निजी प्रश्न-उत्तर में सहेजा गया। कोई SIE अनुरोध नहीं हुआ।',
    'Removed from your private Q&A set.': 'आपके निजी प्रश्न-उत्तर से हटाया गया।',
    'A little support, on your terms.': 'आपकी शर्तों पर, थोड़ी मदद।',
    'Monthly check-in': 'मासिक समीक्षा', 'Daily suggestions': 'दैनिक सुझाव',
    'Self-reported tracking': 'स्व-रिपोर्ट ट्रैकिंग', 'Owner-reviewed finance': 'मालिक द्वारा समीक्षा किया वित्त',
    'That change could not be saved. Your records are unchanged. Please try again.': 'यह बदलाव सहेजा नहीं जा सका। आपके रिकॉर्ड नहीं बदले हैं। फिर कोशिश करें।',
    'We couldn’t load welcome messages': 'स्वागत संदेश लोड नहीं हो सके',
    'No welcome messages scheduled.': 'कोई स्वागत संदेश शेड्यूल नहीं है।',
    'Schedule a welcome': 'स्वागत संदेश शेड्यूल करें', 'Close form': 'फ़ॉर्म बंद करें',
    'A welcome, on their terms.': 'उनकी पसंद के अनुसार स्वागत।',
    'Recipient name': 'प्राप्तकर्ता का नाम', 'Schedule welcome': 'स्वागत शेड्यूल करें',
    'No approved invoices with a usable phone number are available yet.': 'अभी उपयोगी फ़ोन नंबर वाला कोई स्वीकृत इनवॉइस उपलब्ध नहीं है।',
    'Choose an approved invoice': 'स्वीकृत इनवॉइस चुनें', 'Choose an invoice': 'इनवॉइस चुनें',
    'Follow-up date and time': 'फ़ॉलो-अप की तारीख़ और समय',
    'Choose a date and time.': 'तारीख़ और समय चुनें।',
    'Choose a future date and time.': 'भविष्य की तारीख़ और समय चुनें।',
    'Choose an approved invoice.': 'स्वीकृत इनवॉइस चुनें।',
    'Add a short outcome before saving.': 'सहेजने से पहले संक्षिप्त परिणाम जोड़ें।',
    'Keep the outcome under 1,000 characters.': 'परिणाम 1,000 अक्षरों से कम रखें।',
    'Enter the recipient’s name.': 'प्राप्तकर्ता का नाम दर्ज करें।',
    'Enter a valid phone number.': 'मान्य फ़ोन नंबर दर्ज करें।',
    'Enter at least 8 digits.': 'कम से कम 8 अंक दर्ज करें।',
    'Confirm the recipient opted in before scheduling.': 'शेड्यूल करने से पहले पुष्टि करें कि प्राप्तकर्ता ने सहमति दी है।',
    'Record when permission was given.': 'अनुमति दिए जाने का समय दर्ज करें।',
    'Add at least 8 characters of permission evidence.': 'अनुमति के प्रमाण में कम से कम 8 अक्षर जोड़ें।',
    'Keep evidence under 500 characters.': 'प्रमाण 500 अक्षरों से कम रखें।',
    'This conversation could not be loaded.': 'यह बातचीत लोड नहीं हो सकी।',
    'Saved review history is unavailable.': 'सहेजा गया समीक्षा इतिहास उपलब्ध नहीं है।',
    'Your in-app note could not be saved.': 'ऐप में आपका नोट सहेजा नहीं जा सका।',
    'This file could not be read.': 'यह फ़ाइल पढ़ी नहीं जा सकी।',
    'Review every extracted field. Nothing is saved until you confirm.': 'निकाले गए हर फ़ील्ड की समीक्षा करें। आपकी पुष्टि तक कुछ भी सहेजा नहीं जाएगा।',
    'Receipt reading failed. You can enter the invoice manually.': 'रसीद पढ़ना विफल हुआ। आप इनवॉइस मैन्युअल रूप से दर्ज कर सकते हैं।',
    'Enter a customer name before saving the draft.': 'ड्राफ़्ट सहेजने से पहले ग्राहक का नाम दर्ज करें।',
    'Draft saved for owner review.': 'ड्राफ़्ट मालिक की समीक्षा के लिए सहेजा गया।',
    'The invoice draft could not be saved.': 'इनवॉइस ड्राफ़्ट सहेजा नहीं जा सका।',
    'Business AI could not be confirmed off. You remain signed in; try again.': 'व्यवसाय AI बंद होने की पुष्टि नहीं हो सकी। आप साइन इन रहेंगे; फिर कोशिश करें।',
    'Business AI is off, but sign-out could not finish. Please try again.': 'व्यवसाय AI बंद है, लेकिन साइन आउट पूरा नहीं हुआ। फिर कोशिश करें।',
    'Business AI status could not load. Refresh to try again.': 'व्यवसाय AI स्थिति लोड नहीं हुई। फिर कोशिश करने के लिए रीफ़्रेश करें।',
    'Save your SIE key and a separate AI PIN under API settings first.': 'पहले API सेटिंग्स में अपनी SIE कुंजी और अलग AI PIN सहेजें।',
    'The business AI setting could not be saved.': 'व्यवसाय AI सेटिंग सहेजी नहीं जा सकी।',
    'Enter your 4–8 digit AI PIN.': 'अपना 4–8 अंकों का AI PIN दर्ज करें।',
    'The AI PIN could not be verified.': 'AI PIN सत्यापित नहीं हो सका।',
    'Invoice details': 'इनवॉइस विवरण', 'Invoice total': 'इनवॉइस कुल',
    'Invoice date': 'इनवॉइस तारीख़', 'Due date': 'देय तारीख़',
    'Make corrections here before approval.': 'स्वीकृति से पहले यहाँ सुधार करें।',
    'Invoice approved.': 'इनवॉइस स्वीकृत हुआ।', 'Approving…': 'स्वीकृत हो रहा है…',
    'Approve invoice': 'इनवॉइस स्वीकृत करें', 'Cancel invoice': 'इनवॉइस रद्द करें',
    'Cancel this invoice? This cannot be undone.': 'यह इनवॉइस रद्द करें? इसे वापस नहीं किया जा सकता।',
    'Invoice cancelled.': 'इनवॉइस रद्द हुआ।', 'Invoice number': 'इनवॉइस नंबर',
    'Supplier GSTIN': 'आपूर्तिकर्ता GSTIN', 'Taxable amount (₹)': 'कर योग्य राशि (₹)',
    'GST amount (₹)': 'GST राशि (₹)', 'Invoice total (₹)': 'इनवॉइस कुल (₹)',
    'Customer name': 'ग्राहक का नाम', 'Customer phone': 'ग्राहक का फ़ोन',
    'Source text': 'स्रोत पाठ', 'Business · reviewed guidance': 'व्यवसाय · समीक्षा किया मार्गदर्शन',
    'No attention flagged': 'ध्यान आवश्यक नहीं', 'Analysis unavailable': 'विश्लेषण उपलब्ध नहीं',
    'Analysis in progress': 'विश्लेषण जारी', 'Owner review': 'मालिक की समीक्षा',
    'Report received': 'रिपोर्ट प्राप्त', 'Request sent': 'अनुरोध भेजा गया',
    'Reminder sent': 'रिमाइंडर भेजा गया', 'Question sent': 'प्रश्न भेजा गया',
    'Reply received': 'उत्तर प्राप्त', 'Call recommended': 'कॉल की सिफ़ारिश',
    'Missed today': 'आज छूटा', 'Could not send': 'भेजा नहीं जा सका',
    'Paused · WhatsApp setup': 'रुका हुआ · WhatsApp सेटअप',
    'Paused until WhatsApp setup is ready.': 'WhatsApp सेटअप तैयार होने तक रुका हुआ।',
    'Owner-approved question sent': 'मालिक द्वारा स्वीकृत प्रश्न भेजा गया',
    'Manager’s reply': 'मैनेजर का जवाब', 'Assessment suggestion:': 'आकलन सुझाव:',
    'Manual call logged': 'मैन्युअल कॉल दर्ज की गई', 'Owner note:': 'मालिक का नोट:',
    'SIE reading · suggestion only': 'SIE विश्लेषण · केवल सुझाव',
    'Finance signal': 'वित्त संकेत', 'Evidence:': 'प्रमाण:',
    'Your business desk didn’t load': 'आपका व्यवसाय डेस्क लोड नहीं हुआ',
    'The new passwords do not match.': 'नए पासवर्ड मेल नहीं खाते।',
    'The PIN entries do not match.': 'PIN प्रविष्टियाँ मेल नहीं खातीं।',
    'Settings could not be loaded.': 'सेटिंग्स लोड नहीं हो सकीं।',
    'The request could not be completed.': 'अनुरोध पूरा नहीं हो सका।',
    'API settings password updated.': 'API सेटिंग्स पासवर्ड अपडेट हुआ।',
    'API settings password created.': 'API सेटिंग्स पासवर्ड बनाया गया।',
    'Private API settings unlocked for 15 minutes.': 'निजी API सेटिंग्स 15 मिनट के लिए अनलॉक हुईं।',
    'AI activation PIN saved.': 'AI सक्रियण PIN सहेजा गया।',
    'Your SIE key was encrypted and saved for this account.': 'आपकी SIE कुंजी एन्क्रिप्ट करके इस खाते में सहेजी गई।',
    'WhatsApp credentials were encrypted and saved for this account.': 'WhatsApp क्रेडेंशियल एन्क्रिप्ट करके इस खाते में सहेजे गए।',
    'Telegram bot connected to this app.': 'Telegram बॉट इस ऐप से कनेक्ट हुआ।',
    'Private API settings locked.': 'निजी API सेटिंग्स लॉक हुईं।',
    'The product could not be saved.': 'उत्पाद सहेजा नहीं जा सका।',
    'The product library could not be loaded.': 'उत्पाद सूची लोड नहीं हो सकी।',
    'The product could not be removed.': 'उत्पाद हटाया नहीं जा सका।',
    'Product and its saved vector were removed.': 'उत्पाद और उसका सहेजा वेक्टर हटा दिया गया।',
    'Choose a JPEG, PNG, WebP, or PDF file.': 'JPEG, PNG, WebP या PDF फ़ाइल चुनें।',
    'Attachments must be 5 MB or smaller.': 'अटैचमेंट 5 MB या उससे छोटी होनी चाहिए।',
    'Choose a future time in your local timezone. It is saved as an exact date and time.': 'अपने स्थानीय समय क्षेत्र में भविष्य का समय चुनें। यह सटीक तारीख़ और समय के रूप में सहेजा जाएगा।',
    'The message is currently being processed.': 'संदेश अभी संसाधित हो रहा है।',
    'WhatsApp accepted this message for delivery. This does not mean it was read.': 'WhatsApp ने संदेश डिलीवरी के लिए स्वीकार किया। इसका अर्थ यह नहीं कि इसे पढ़ा गया।',
    'WhatsApp confirmed this message reached the recipient.': 'WhatsApp ने पुष्टि की कि संदेश प्राप्तकर्ता तक पहुँचा।',
    'WhatsApp confirmed the recipient read this message.': 'WhatsApp ने पुष्टि की कि प्राप्तकर्ता ने संदेश पढ़ा।',
    'This scheduled message was cancelled.': 'यह शेड्यूल किया संदेश रद्द हुआ।',
    'WhatsApp sending readiness': 'WhatsApp भेजने की तैयारी',
    'A considered first hello': 'सोच-समझकर पहला अभिवादन',
    'Schedule a welcome message': 'स्वागत संदेश शेड्यूल करें',
    'The approved WhatsApp template inserts the recipient’s name. Message wording is managed through the approved template.': 'स्वीकृत WhatsApp टेम्पलेट प्राप्तकर्ता का नाम जोड़ता है। संदेश का पाठ स्वीकृत टेम्पलेट से नियंत्रित होता है।',
    'Name as they know your business': 'वह नाम जिससे वे आपका व्यवसाय जानते हैं',
    'Include the country code where needed.': 'जहाँ आवश्यक हो देश कोड शामिल करें।',
    'For example: agreed in person at the shop on 14 June.': 'उदाहरण: 14 जून को दुकान पर व्यक्तिगत रूप से सहमति दी।',
    'Permission comes first': 'अनुमति सबसे पहले',
    'Only schedule this if the person explicitly agreed to receive a WhatsApp welcome message from your business.': 'इसे तभी शेड्यूल करें जब व्यक्ति ने आपके व्यवसाय से WhatsApp स्वागत संदेश पाने की स्पष्ट सहमति दी हो।',
    'I confirm this person opted in to receiving a WhatsApp welcome message.': 'मैं पुष्टि करता/करती हूँ कि इस व्यक्ति ने WhatsApp स्वागत संदेश पाने की सहमति दी है।',
    'When did they give permission?': 'उन्होंने अनुमति कब दी?',
    'Short permission evidence': 'अनुमति का संक्षिप्त प्रमाण',
    'Send date and time': 'भेजने की तारीख़ और समय',
    'Calls, on your terms.': 'कॉल, आपकी शर्तों पर।',
    'Schedule a follow-up call': 'फ़ॉलो-अप कॉल शेड्यूल करें',
    'A task for you or your approved AI calling setup. Nothing calls automatically.': 'आपके लिए या स्वीकृत AI कॉलिंग सेटअप के लिए एक कार्य। कोई कॉल अपने आप नहीं होती।',
    'Approved invoice and contact': 'स्वीकृत इनवॉइस और संपर्क',
    'Who will make the call?': 'कॉल कौन करेगा?', 'I’ll call': 'मैं कॉल करूँगा/करूँगी',
    'A reminder for you to use the contact’s phone number.': 'संपर्क के फ़ोन नंबर पर कॉल करने के लिए रिमाइंडर।',
    'AI voice call': 'AI वॉइस कॉल', 'Paused; requires recorded permission and your approval.': 'रुका हुआ; दर्ज अनुमति और आपकी स्वीकृति आवश्यक।',
    'Customer permission is required': 'ग्राहक की अनुमति आवश्यक है',
    'Permission duration': 'अनुमति की अवधि', 'Temporary · valid for 7 days': 'अस्थायी · 7 दिनों के लिए मान्य',
    'Permanent until withdrawn': 'वापस लिए जाने तक स्थायी', 'When was permission given?': 'अनुमति कब दी गई थी?',
    'Not now': 'अभी नहीं', 'Saving task…': 'कार्य सहेजा जा रहा है…',
    'Schedule my call': 'मेरी कॉल शेड्यूल करें', 'Save AI call request': 'AI कॉल अनुरोध सहेजें',
    'Record the call outcome': 'कॉल का परिणाम दर्ज करें', 'Save outcome': 'परिणाम सहेजें',
    'Saving outcome…': 'परिणाम सहेजा जा रहा है…', 'Call outcome saved.': 'कॉल का परिणाम सहेजा गया।',
    'Follow-up task cancelled.': 'फ़ॉलो-अप कार्य रद्द हुआ।',
    'Ready for your call': 'आपकी कॉल के लिए तैयार', 'Needs your approval': 'आपकी स्वीकृति आवश्यक',
    'Paused · setup required': 'रुका हुआ · सेटअप आवश्यक', 'Outcome recorded': 'परिणाम दर्ज',
    'Amount not recorded': 'राशि दर्ज नहीं', 'Date not recorded': 'तारीख़ दर्ज नहीं',
    'Duration not supplied': 'अवधि उपलब्ध नहीं', 'Not scheduled': 'शेड्यूल नहीं',
    'Loading private playback…': 'निजी प्लेबैक लोड हो रहा है…',
    'Playback unavailable': 'प्लेबैक उपलब्ध नहीं', 'Preparing private playback…': 'निजी प्लेबैक तैयार हो रहा है…',
    'Load private audio': 'निजी ऑडियो लोड करें', 'Close player': 'प्लेयर बंद करें',
    'unauthorized': 'अनधिकृत अनुरोध', 'forbidden': 'अनुमति नहीं है',
    'invalid_request': 'अनुरोध मान्य नहीं है', 'rate_limited': 'बहुत अधिक अनुरोध; कुछ देर बाद कोशिश करें',
    'not_found': 'रिकॉर्ड नहीं मिला', 'conflict': 'यह बदलाव मौजूदा स्थिति से टकराता है',
    'validation_error': 'कृपया दर्ज की गई जानकारी जाँचें',
    'business_ai_disabled': 'व्यवसाय AI बंद है', 'invalid_ai_pin': 'AI PIN मान्य नहीं है',
    'sie_key_missing': 'SIE कुंजी कॉन्फ़िगर नहीं है', 'quota_exceeded': 'आज की SIE अनुरोध सीमा पूरी हो गई है',
    'whatsapp_not_configured': 'WhatsApp सेटअप कॉन्फ़िगर नहीं है',
    'Awaiting review': 'समीक्षा की प्रतीक्षा', 'Reviewed': 'समीक्षा की गई',
    'Dismissed': 'खारिज', 'Waiting for your review': 'आपकी समीक्षा की प्रतीक्षा',
    'YouTube · read only': 'YouTube · केवल पढ़ने के लिए',
    'Import comments for owner review': 'मालिक की समीक्षा के लिए टिप्पणियाँ आयात करें',
    'Channel to import': 'आयात करने के लिए चैनल', 'Choose a channel': 'चैनल चुनें',
    'Channel list could not be loaded.': 'चैनल सूची लोड नहीं हो सकी।',
    'No channels are available in this Google account.': 'इस Google खाते में कोई चैनल उपलब्ध नहीं है।',
    'Instagram and WhatsApp': 'Instagram और WhatsApp',
    'Connect business accounts for message review': 'संदेश समीक्षा के लिए व्यवसाय खाते कनेक्ट करें',
    'Messages are saved for owner review only. This app does not reply or send messages automatically.': 'संदेश केवल मालिक की समीक्षा के लिए सहेजे जाते हैं। यह ऐप अपने आप जवाब या संदेश नहीं भेजता।',
    'Telegram webhook cleanup pending': 'Telegram वेबहुक हटाना बाकी है',
    'Message intake is disabled in this app. Retry removing the webhook; the app uses the encrypted saved token, or you can enter it again.': 'इस ऐप में संदेश प्राप्त करना बंद है। वेबहुक हटाने के लिए फिर कोशिश करें; ऐप एन्क्रिप्ट किया सहेजा टोकन उपयोग करेगा या आप इसे फिर दर्ज कर सकते हैं।',
    'Bring Telegram messages into review': 'Telegram संदेशों को समीक्षा में लाएँ',
    'Telegram bot token': 'Telegram बॉट टोकन',
    'I understand this replaces the bot’s current webhook': 'मैं समझता/समझती हूँ कि इससे बॉट का मौजूदा वेबहुक बदलेगा',
    'Each owner connects a separate bot. Incoming messages stay scoped to this signed-in account. The bot token is encrypted at rest and never shown back to the browser.': 'हर मालिक अलग बॉट कनेक्ट करता है। आने वाले संदेश इसी साइन-इन खाते तक सीमित रहते हैं। बॉट टोकन सहेजते समय एन्क्रिप्ट होता है और ब्राउज़र में वापस नहीं दिखाया जाता।',
    'Incoming private messages will be saved as unreviewed Telegram inquiries. No message is sent automatically.': 'आने वाले निजी संदेश बिना समीक्षा वाली Telegram पूछताछ के रूप में सहेजे जाएँगे। कोई संदेश अपने आप नहीं भेजा जाएगा।',
    'Save a customer message': 'ग्राहक का संदेश सहेजें',
    'Keep the original wording. Suggestions can be checked afterwards.': 'मूल शब्दावली बनाए रखें। सुझाव बाद में जाँचे जा सकते हैं।',
    'Load development demo': 'डेवलपमेंट डेमो लोड करें',
    'Channel': 'चैनल', 'Sender name or handle': 'भेजने वाले का नाम या हैंडल',
    'Message or post link': 'संदेश या पोस्ट लिंक', 'Reference ID': 'संदर्भ ID',
    'Customer message': 'ग्राहक संदेश', 'Entry mode': 'प्रविष्टि का प्रकार',
    'Message queue': 'संदेश कतार', 'PRIVATE': 'निजी',
    'Original message': 'मूल संदेश', 'Open source reference': 'स्रोत संदर्भ खोलें',
    'SIE suggestion': 'SIE सुझाव',
    'AI-generated details are suggestions only. Verify against the original message before deciding.': 'AI-जनित विवरण केवल सुझाव हैं। निर्णय से पहले मूल संदेश से मिलान करें।',
    'Review this Telegram message before preparing a suggestion.': 'सुझाव तैयार करने से पहले इस Telegram संदेश की समीक्षा करें।',
    'Possible intent': 'संभावित आशय', 'No suggestion prepared yet.': 'अभी कोई सुझाव तैयार नहीं।',
    'Owner recorded WhatsApp opt-in': 'मालिक ने WhatsApp सहमति दर्ज की',
    'Only select this when the customer has explicitly agreed. This does not send a message.': 'इसे तभी चुनें जब ग्राहक ने स्पष्ट सहमति दी हो। इससे कोई संदेश नहीं भेजा जाता।',
    'Consent evidence': 'सहमति का प्रमाण',
    'Record the source of consent, not an assumption.': 'सहमति का स्रोत दर्ज करें, अनुमान नहीं।',
    'Mark reviewed': 'समीक्षित चिह्नित करें',
    'WhatsApp follow-up consent recorded': 'WhatsApp फ़ॉलो-अप सहमति दर्ज',
    'Withdrawing consent disables any future WhatsApp follow-up. No message is sent.': 'सहमति वापस लेने से आगे के WhatsApp फ़ॉलो-अप बंद हो जाते हैं। कोई संदेश नहीं भेजा जाता।',
    'Choose a message to review': 'समीक्षा के लिए संदेश चुनें',
    'Your original message and any SIE suggestion will appear here, side by side.': 'आपका मूल संदेश और कोई SIE सुझाव यहाँ साथ-साथ दिखेंगे।',
    'Business AI is off. Message capture and owner review still work; SIE suggestions are paused. Turn AI on from the Owner dashboard.': 'व्यवसाय AI बंद है। संदेश दर्ज करना और मालिक की समीक्षा जारी है; SIE सुझाव रुके हैं। मालिक डैशबोर्ड से AI चालू करें।',
    'Connect a business account': 'व्यवसाय खाता कनेक्ट करें',
    'Review customer messages': 'ग्राहक संदेशों की समीक्षा करें',
    'All inquiries': 'सभी पूछताछ', 'All': 'सभी',
    'Open': 'खुले', 'Completed': 'पूरे हुए', 'Nothing in this view.': 'इस दृश्य में कुछ नहीं।',
    'No calls on the list.': 'सूची में कोई कॉल नहीं।',
    'Try another filter to see more follow-ups.': 'और फ़ॉलो-अप देखने के लिए दूसरा फ़िल्टर आज़माएँ।',
    'When an approved invoice needs a conversation, put a clear next step here.': 'जब स्वीकृत इनवॉइस पर बातचीत आवश्यक हो, तो अगला स्पष्ट कदम यहाँ रखें।',
    'Schedule the first call': 'पहली कॉल शेड्यूल करें',
    'Filter calls': 'कॉल फ़िल्टर करें', 'Your number, your decision.': 'आपका नंबर, आपका निर्णय।',
    'Keep pending': 'लंबित रखें', 'Recording…': 'दर्ज हो रहा है…',
    'Approve request only': 'केवल अनुरोध स्वीकृत करें',
    'Approve this AI call request?': 'यह AI कॉल अनुरोध स्वीकृत करें?',
    'No contact will be called.': 'किसी संपर्क को कॉल नहीं किया जाएगा।',
    'Permission recorded:': 'अनुमति दर्ज:',
    'Temporary, valid for 7 days': 'अस्थायी, 7 दिनों के लिए मान्य',
    'Permanent': 'स्थायी', 'Permission evidence saved on this task.': 'इस कार्य पर अनुमति का प्रमाण सहेजा गया।',
    'Manual calls open the contact’s dialer. AI requests never call without available setup.': 'मैन्युअल कॉल संपर्क का डायलर खोलती है। उपलब्ध सेटअप के बिना AI अनुरोध कभी कॉल नहीं करते।',
    'AI voice calling is ready': 'AI वॉइस कॉलिंग तैयार है',
    'AI voice calls are paused': 'AI वॉइस कॉल रुकी हुई हैं',
    'Live calling is paused until every call adapter is configured.': 'हर कॉल अडैप्टर कॉन्फ़िगर होने तक लाइव कॉलिंग रुकी है।',
    'Available': 'उपलब्ध', 'Unavailable': 'अनुपलब्ध', 'Setup required': 'सेटअप आवश्यक',
    'That invoice is no longer eligible. Refresh the list and choose an approved invoice with a valid phone number.': 'यह इनवॉइस अब योग्य नहीं है। सूची रीफ़्रेश करें और मान्य फ़ोन नंबर वाला स्वीकृत इनवॉइस चुनें।',
    'A valid customer phone number is required for a manual call.': 'मैन्युअल कॉल के लिए ग्राहक का मान्य फ़ोन नंबर आवश्यक है।',
  },
};

const manualHindiMessages: Messages = {
  'Permanently delete “{fileName}” and its saved analysis? This cannot be undone.': '“{fileName}” और उसका सहेजा विश्लेषण स्थायी रूप से हटाएँ? इसे वापस नहीं किया जा सकता।',
  'Deactivate {name}? They will no longer be part of future report requests.': 'क्या {name} को निष्क्रिय करें? उन्हें भविष्य के रिपोर्ट अनुरोधों में शामिल नहीं किया जाएगा।',
  '{name} deactivated.': '{name} निष्क्रिय किए गए।',
  'Cancel the follow-up task for {name}?': 'क्या {name} के लिए फ़ॉलो-अप कार्य रद्द करें?',
  'Cancel the welcome message scheduled for {name}?': 'क्या {name} के लिए शेड्यूल किया गया स्वागत संदेश रद्द करें?',
  'Remove {name} and its saved vector from this account?': 'क्या {name} और इस खाते में उसका सहेजा वेक्टर हटाएँ?',
  'Delete this self-reported monthly value?': 'क्या यह स्व-रिपोर्ट किया गया मासिक मान हटाएँ?',
  'Delete this saved suggestion?': 'क्या यह सहेजा गया सुझाव हटाएँ?',
  'Delete this bank notification and its proposal?': 'क्या यह बैंक सूचना और उसका प्रस्ताव हटाएँ?',
  'Delete this call transcript and review?': 'क्या यह कॉल ट्रांसक्रिप्ट और समीक्षा हटाएँ?',
  'Disconnect YouTube and remove the saved authorization?': 'क्या YouTube को डिस्कनेक्ट करके सहेजी गई अनुमति हटाएँ?',
  'Stop capturing messages from all connected Instagram and WhatsApp business accounts?': 'क्या सभी जुड़े Instagram और WhatsApp बिज़नेस खातों से संदेश लेना बंद करें?',
  '· Opt-out source:': '· सहमति वापसी का स्रोत:',
  'Inbox for {name}': '{name} का इनबॉक्स',
  'Write a private note for {name}': '{name} के लिए निजी नोट लिखें',
  'Edit {name}': '{name} संपादित करें',
  'Remove {name}': '{name} हटाएँ',
  'Private audio recording: {fileName}': 'निजी ऑडियो रिकॉर्डिंग: {fileName}',
  'Permanently delete {fileName}': '{fileName} स्थायी रूप से हटाएँ',
  'Remove saved question: {question}': 'सहेजा गया प्रश्न हटाएँ: {question}',
  'Delete saved suggestion: {name}': 'सहेजा गया सुझाव हटाएँ: {name}',
  'Add a private owner note…': 'मालिक का निजी नोट जोड़ें…',
  'Save an owner note in this app…': 'इस ऐप में मालिक का नोट सहेजें…',
  'Write a private note…': 'निजी नोट लिखें…',
  "Emergency shutdown: permanently delete this account's saved SIE key and turn Business AI off now? The app cannot recover the key; you must enter it again and use your AI PIN to turn AI back on.": 'आपातकालीन शटडाउन: इस खाते की सहेजी गई SIE कुंजी स्थायी रूप से हटाकर Business AI अभी बंद करें? ऐप कुंजी वापस नहीं ला सकता; AI फिर चालू करने के लिए आपको कुंजी दोबारा दर्ज करके अपना AI PIN इस्तेमाल करना होगा।',
  'Remove the saved WhatsApp credentials from this account? Scheduled sends will remain paused until you save credentials again.': 'क्या इस खाते से सहेजे गए WhatsApp क्रेडेंशियल हटाएँ? दोबारा क्रेडेंशियल सहेजने तक शेड्यूल किए गए संदेश रुके रहेंगे।',
  'Configured AI request allowance as a share of the hard stop': 'हार्ड स्टॉप की तुलना में कॉन्फ़िगर की गई AI अनुरोध सीमा',
  'Illustrative production achievement': 'उदाहरण के लिए उत्पादन उपलब्धि',
  'Illustrative turnover change magnitude': 'उदाहरण के लिए कारोबार में बदलाव',
  'per IST calendar day: allowance / hard stop': 'प्रति IST कैलेंडर दिन: सीमा / हार्ड स्टॉप',
  'of the sample target': 'नमूना लक्ष्य का',
  'sample change vs. prior period': 'पिछली अवधि की तुलना में नमूने का बदलाव',
  'Invoice or payment': 'इनवॉइस या भुगतान',
  'Product or quote': 'उत्पाद या कोटेशन',
  'Support': 'सहायता',
  'Other': 'अन्य',
  'Development demo': 'डेवलपमेंट डेमो',
  'Telegram webhook': 'Telegram वेबहुक',
  'Meta webhook': 'Meta वेबहुक',
  'YouTube import': 'YouTube आयात',
  'Manual': 'मैन्युअल',
  'Switch to light mode': 'लाइट मोड पर जाएँ',
  'Switch to dark mode': 'डार्क मोड पर जाएँ',
  'Showing {role} managers and their reports.': '{role} प्रबंधकों और उनकी रिपोर्टों को दिखा रहे हैं।',
  'Connected business accounts: {value1}. New messages enter this review queue.': 'कनेक्टेड बिज़नेस अकाउंट: {value1}. नए संदेश इस समीक्षा कतार में आते हैं।',
  'Possible languages: {value1}.': 'संभावित भाषाएँ: {value1}.',
  'Manual language hint: {value1}.': 'मैन्युअल भाषा संकेत: {value1}.',
  'Likely {value1}, based on the {value2} script.': '{value2} लिपि के आधार पर संभावित भाषा {value1} है।',
  '{value1} script detected; the exact language is ambiguous.': '{value1} लिपि पहचानी गई; सटीक भाषा स्पष्ट नहीं है।',
  '{value1} detected. Choose a language if one should guide field extraction.': '{value1} पहचानी गई। फ़ील्ड निकालने के लिए भाषा चुनें।',
  'There was too little readable text to detect a script. Choose a language if known.': 'लिपि पहचानने के लिए पढ़ने योग्य टेक्स्ट बहुत कम था। भाषा पता हो तो उसे चुनें।',
  'English': 'अंग्रेज़ी',
  'Assamese': 'असमिया',
  'Bengali': 'बांग्ला',
  'Bodo': 'बोडो',
  'Dogri': 'डोगरी',
  'Gujarati': 'गुजराती',
  'Hindi': 'हिन्दी',
  'Kannada': 'कन्नड़',
  'Kashmiri': 'कश्मीरी',
  'Konkani': 'कोंकणी',
  'Maithili': 'मैथिली',
  'Malayalam': 'मलयालम',
  'Manipuri': 'मणिपुरी',
  'Marathi': 'मराठी',
  'Nepali': 'नेपाली',
  'Odia': 'ओड़िया',
  'Punjabi': 'पंजाबी',
  'Sanskrit': 'संस्कृत',
  'Santali': 'संथाली',
  'Sindhi': 'सिंधी',
  'Tamil': 'तमिल',
  'Telugu': 'तेलुगु',
  'Urdu': 'उर्दू',
  'Clear': 'स्पष्ट',
  'Needs review': 'समीक्षा आवश्यक',
  'Not enough data': 'पर्याप्त डेटा नहीं',
  'Analyzed': 'विश्लेषित',
  'Received': 'प्राप्त',
  'Boss': 'बॉस',
  'Supervisor': 'सुपरवाइज़र',
  'Attention': 'ध्यान दें',
  'Uncertain': 'अनिश्चित',
  'Inflow': 'आवक',
  'Outflow': 'जावक',
  'Unknown': 'अज्ञात',
  'Pending': 'लंबित',
  'Confirmed': 'पुष्टि की गई',
  'Rejected': 'अस्वीकृत',
  'Awaiting Review': 'समीक्षा की प्रतीक्षा',
  'Needs Review': 'समीक्षा आवश्यक',
  'Temporary (7 days)': 'अस्थायी (7 दिन)',
  'Permanent': 'स्थायी',
  'on': 'चालू',
  'off': 'बंद',
  'clear': 'स्पष्ट',
  'needs review': 'समीक्षा आवश्यक',
  'not enough data': 'पर्याप्त डेटा नहीं',
  'insufficient data': 'अपर्याप्त डेटा',
  'analyzed': 'विश्लेषित',
  'received': 'प्राप्त',
  'ready': 'तैयार',
  'not ready': 'तैयार नहीं',
  'checking': 'जाँच जारी',
  'unavailable': 'उपलब्ध नहीं',
  'off or not ready': 'बंद या तैयार नहीं',
  'not configured': 'कॉन्फ़िगर नहीं',
  'inflow': 'आवक',
  'outflow': 'जावक',
  'unknown': 'अज्ञात',
  'pending': 'लंबित',
  'confirmed': 'पुष्टि की गई',
  'rejected': 'अस्वीकृत',
  'uploaded': 'अपलोड किया गया',
  'analysis unavailable': 'विश्लेषण उपलब्ध नहीं',
  'temporary (7 days)': 'अस्थायी (7 दिन)',
  'permanent': 'स्थायी',
};
const hindiMessages: Messages = { ...messages.hi, ...extraHindiMessages, ...dynamicHindiMessages, ...manualHindiMessages };
const templateTranslations = Object.entries(hindiMessages)
  .filter(([source]) => /\{[A-Za-z0-9_]+\}/.test(source))
  .sort(([left], [right]) => right.length - left.length)
  .map(([source, target]) => {
    const placeholders: string[] = [];
    const parts = normalizeForLookup(source).split(/(\{[A-Za-z0-9_]+\})/g);
    const pattern = parts.map((part) => {
      const placeholder = /^\{([A-Za-z0-9_]+)\}$/.exec(part);
      if (placeholder) {
        placeholders.push(placeholder[1]);
        return '(.+?)';
      }
      return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    }).join('');
    return { regex: new RegExp(`^${pattern}$`, 'u'), placeholders, target };
  });

export function getLocale(): Locale {
  if (typeof window === 'undefined') return 'en';
  try {
    return window.localStorage.getItem('ai-money-maker-locale') === 'hi' ? 'hi' : 'en';
  } catch {
    return 'en';
  }
}

export function setActiveLocale(locale: Locale) {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem('ai-money-maker-locale', locale);
    } catch {
      // The current tab still changes language if browser storage is unavailable.
    }
    document.documentElement.lang = locale === 'hi' ? 'hi-IN' : 'en-IN';
  }
}

function normalizeForLookup(value: string) {
  return value.replace(/\s+/g, ' ').trim();
}

export function translate(value: string, locale = getLocale()): string {
  const trimmed = value.trim();
  if (!trimmed || locale === 'en') return value;
  const normalized = normalizeForLookup(trimmed);
  const direct = hindiMessages[normalized];
  if (direct) return value.replace(trimmed, direct);
  for (const template of templateTranslations) {
    const match = template.regex.exec(normalized);
    if (!match) continue;
    const translated = template.placeholders.reduce(
      (result, key, index) => result.replaceAll(`{${key}}`, match[index + 1]),
      template.target,
    );
    return value.replace(trimmed, translated);
  }
  return value;
}

export function translateTemplate(
  template: string,
  replacements: Record<string, string>,
  locale = getLocale(),
) {
  let translated = translate(template, locale);
  for (const [key, value] of Object.entries(replacements)) {
    translated = translated.replaceAll(`{${key}}`, value);
  }
  return translated;
}

type LocaleContextValue = { locale: Locale; setLocale: (locale: Locale) => void; t: (text: string) => string; formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string; formatDate: (value: Date, options?: Intl.DateTimeFormatOptions) => string };
const LocaleContext = createContext<LocaleContextValue | null>(null);

const excludedText = 'script,style,noscript,input,textarea,code,pre,.cl-rootBox,.oi-contact-name,.oi-contact-sub,[data-user-content="true"],.whitespace-pre-wrap,[data-testid^="text-invoice-customer"],[data-testid^="text-call-outcome"],[data-testid^="text-welcome-recipient"]';
const excludedAttributes = '.cl-rootBox,[data-user-content="true"]';

function LocaleDomBridge({ locale }: { locale: Locale }) {
  const textState = useRef(new WeakMap<Text, { source: string; applied: string }>());
  const attributeState = useRef(new WeakMap<Element, Map<string, { source: string; applied: string }>>());

  useEffect(() => {
    document.documentElement.lang = locale === 'hi' ? 'hi-IN' : 'en-IN';
    const attributes = ['aria-label', 'aria-description', 'title', 'placeholder', 'alt'];
    const applyAttribute = (element: Element, name: string) => {
      if (element.closest(excludedAttributes)) return;
      const current = element.getAttribute(name);
      if (current === null) return;
      let state = attributeState.current.get(element);
      if (!state) {
        state = new Map();
        attributeState.current.set(element, state);
      }
      const previous = state.get(name);
      const source = previous && current === previous.applied ? previous.source : current;
      const applied = translate(source, locale);
      state.set(name, { source, applied });
      if (applied !== current) element.setAttribute(name, applied);
    };

    const visit = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node as Text;
        const parent = text.parentElement;
        if (!parent || parent.closest(excludedText)) return;
        const current = text.nodeValue ?? '';
        const previous = textState.current.get(text);
        const source = previous && current === previous.applied ? previous.source : current;
        const applied = translate(source, locale);
        textState.current.set(text, { source, applied });
        if (applied !== current) text.nodeValue = applied;
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const element = node as Element;
      if (element.closest(excludedAttributes)) return;
      for (const attribute of attributes) applyAttribute(element, attribute);
      if (element.matches('script,style,noscript,input,textarea,code,pre,.cl-rootBox,[data-user-content="true"]')) return;
      for (const child of element.childNodes) visit(child);
    };

    visit(document.body);
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === 'characterData') visit(record.target);
        if (record.type === 'attributes' && record.attributeName) {
          applyAttribute(record.target as Element, record.attributeName);
        }
        if (record.type === 'childList') {
          for (const node of record.addedNodes) visit(node);
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['aria-label', 'aria-description', 'title', 'placeholder', 'alt'] });
    return () => observer.disconnect();
  }, [locale]);
  return null;
}

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(getLocale);
  const setLocale = useCallback((next: Locale) => {
    setActiveLocale(next);
    setLocaleState(next);
  }, []);
  const value = useMemo<LocaleContextValue>(() => ({
    locale, setLocale, t: (text) => translate(text, locale),
    formatNumber: (number, options) => new Intl.NumberFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', options).format(number),
    formatDate: (date, options) => new Intl.DateTimeFormat(
      locale === 'hi' ? 'hi-IN' : 'en-IN',
      { timeZone: 'Asia/Kolkata', ...options },
    ).format(date),
  }), [locale, setLocale]);
  return <LocaleContext.Provider value={value}><LocaleDomBridge locale={locale} />{children}</LocaleContext.Provider>;
}

export function useLocale() {
  const context = useContext(LocaleContext);
  if (!context) throw new Error('useLocale must be used inside LocaleProvider');
  return context;
}

export function LanguageSelector({ compact = false }: { compact?: boolean }) {
  const { locale, setLocale } = useLocale();
  return <div role="group" aria-label={locale === 'hi' ? 'भाषा चुनें' : 'Choose language'} className={`inline-flex items-center rounded-xl border border-[#d8d2c4] bg-[#fbfaf5] p-1 text-xs font-semibold shadow-sm dark:border-[#44544a] dark:bg-[#1c2922] ${compact ? 'gap-0.5' : 'gap-1'}`}>
    <button type="button" aria-pressed={locale === 'en'} aria-label="English" title="English" onClick={() => setLocale('en')} className={`rounded-lg px-2.5 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#286252] ${locale === 'en' ? 'bg-[#286252] text-[#fbf7ec]' : 'text-[#557268] hover:bg-[#f0eee5] dark:text-[#d1ded4]'}`}>EN</button>
    <button type="button" aria-pressed={locale === 'hi'} aria-label="हिन्दी" title="हिन्दी" onClick={() => setLocale('hi')} className={`rounded-lg px-2.5 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#286252] ${locale === 'hi' ? 'bg-[#286252] text-[#fbf7ec]' : 'text-[#557268] hover:bg-[#f0eee5] dark:text-[#d1ded4]'}`}>हि</button>
  </div>;
}

export const localeTag = () => getLocale() === 'hi' ? 'hi-IN' : 'en-IN';
