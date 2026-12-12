package NATIVE_STAFF_PACKAGE;

// A+ Esthetic V3 native calendar for Android. Mirrors the iOS SimplyBook-style
// staff timeline, without a WebView and without copying patient data locally.
import android.app.AlertDialog;
import android.app.Dialog;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.ColorDrawable;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.ViewGroup;
import android.view.Window;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import org.json.JSONArray;
import org.json.JSONObject;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import java.util.function.Consumer;

final class NativeStaffV3Calendar {
    interface Action {
        void send(String id);
    }
    private static final int NAVY=Color.rgb(32,43,61);
    private static final int PINK=Color.rgb(249,27,82);
    private static final int BLUE=Color.rgb(0,153,200);
    private static final int APPOINTMENT_BLUE=Color.rgb(0,125,166);
    private static final int AMBER=Color.rgb(255,190,103);
    private static final int INK=Color.rgb(42,48,58);
    private static final int MUTED=Color.rgb(128,133,142);
    private static final int LINES=Color.rgb(220,226,234);
    private static final int RULER=Color.rgb(246,247,251);
    private static final int PALE=Color.rgb(255,250,235);
    private final Context ctx;
    private JSONObject screen;
    private JSONObject model;
    private final Action callback;
    private final Consumer<Dialog> trackDialog;
    private final boolean english;
    private final int hourStart;
    private final int hourEnd;
    private final int hourHeight;
    private final int rulerWidth;
    private View animatedPage;
    private ScrollView verticalScroll;
    private HorizontalScrollView horizontalScroll;
    private FrameLayout dateHost, timelineHost;
    private TextView headerTitle, monthLabel;
    private NativeStaffV3Calendar gridRenderer;
    private View gridView;
    private int generation;

    NativeStaffV3Calendar(Context context, JSONObject screen, Action callback, Consumer<Dialog> trackDialog) {
        this.ctx=context;
        this.screen=screen;
        this.model=screen.optJSONObject("timeline");
        this.callback=callback;
        this.trackDialog=trackDialog;
        this.english="en".equals(model.optString("language"));
        this.hourStart=Math.max(0,Math.min(23,model.optInt("firstHour",10)));
        this.hourEnd=Math.max(hourStart+1,Math.min(24,model.optInt("lastHour",20)));
        this.hourHeight=d(82);
        this.rulerWidth=d(56);
    }
    private int d(float dp){return (int)(dp*ctx.getResources().getDisplayMetrics().density+.5f);}
    private String t(String german,String englishText){return english?englishText:german;}
    private JSONArray array(String key){JSONArray a=model.optJSONArray(key);return a==null?new JSONArray():a;}
    private String str(JSONObject row,String key){return row==null?"":row.optString(key,"");}
    private JSONObject at(JSONArray a,int idx){JSONObject o=a.optJSONObject(idx);return o==null?new JSONObject():o;}
    private GradientDrawable shape(int color,int radius) {
        GradientDrawable out=new GradientDrawable();
        out.setColor(color);
        out.setCornerRadius(d(radius));
        return out;
    }
    private GradientDrawable oval(int color) {
        GradientDrawable out=new GradientDrawable();
        out.setColor(color);out.setShape(GradientDrawable.OVAL);return out;
    }
    private LinearLayout vertical(){
        LinearLayout l=new LinearLayout(ctx);
        l.setOrientation(LinearLayout.VERTICAL);
        return l;
    }
    private LinearLayout horizontal(){
        LinearLayout l=new LinearLayout(ctx);
        l.setGravity(Gravity.CENTER_VERTICAL);
        return l;
    }
    private LinearLayout.LayoutParams lp(int w,int h){return new LinearLayout.LayoutParams(w,h);}
    private TextView text(String text,float sp,int color,boolean bold) {
        TextView out=new StaffWordSafeTextView(ctx);
        out.setText(text);out.setTextSize(sp);out.setTextColor(color);
        if(bold)out.setTypeface(Typeface.DEFAULT,Typeface.BOLD);
        out.setGravity(Gravity.CENTER_VERTICAL);
        out.setIncludeFontPadding(false);
        return out;
    }
    private TextView clickable(String label,int color,int background,Runnable action,String description) {
        TextView v=text(label,16,color,false);
        v.setGravity(Gravity.CENTER);
        if(background!=Color.TRANSPARENT)v.setBackground(shape(background,8));
        v.setClickable(true);
        v.setFocusable(true);
        v.setContentDescription(description);
        v.setOnClickListener(x->action.run());
        return v;
    }
    private void fire(String id){if(id!=null&&!id.isEmpty())callback.send(id);}
    private String mode(){return model.optString("mode","day");}
    private String selectedDate(){return model.optString("date","");}
    private String selectedProvider(){return model.optString("provider","all");}
    private String modeTitle(){
        switch(mode()){
            case "week":return t("Woche","Week");
            case "provider":return t("Behandler","Provider");
            case "service":return t("Behandlung","Service");
            default:return t("Tagesansicht","Day view");
        }
    }
    private String formatted(String iso,String pattern){
        try{
            SimpleDateFormat parser=new SimpleDateFormat("yyyy-MM-dd",Locale.ROOT);
            parser.setLenient(false);parser.setTimeZone(TimeZone.getTimeZone("Europe/Berlin"));
            Date date=parser.parse(iso);
            SimpleDateFormat printer=new SimpleDateFormat(pattern,Locale.GERMANY);
            printer.setTimeZone(TimeZone.getTimeZone("Europe/Berlin"));
            return printer.format(date);
        }catch(Exception ignored){return iso;}
    }
    // Keep the old page opaque and in place while the bridge fetches data.
    // Only the two grid children participate in the arrival transition.
    private void navigate(String action,int direction,View mover) { fire(action); }
    private void fadeNavigate(String action,int direction){navigate(action,direction,animatedPage);}
    View build(){
        FrameLayout outer=new FrameLayout(ctx);
        outer.setBackgroundColor(Color.WHITE);
        LinearLayout page=vertical();
        outer.addView(page,new FrameLayout.LayoutParams(-1,-1));
        buildHeader(page);
        buildDateBar(page);
        dateHost=new FrameLayout(ctx);
        dateHost.setBackgroundColor(Color.WHITE);
        page.addView(dateHost,lp(-1,d(60)));
        renderDateStrip();
        View separator=new View(ctx);separator.setBackgroundColor(LINES);
        page.addView(separator,lp(-1,d(1)));
        timelineHost=new FrameLayout(ctx);
        timelineHost.setBackgroundColor(Color.WHITE);
        timelineHost.setClipChildren(true);
        page.addView(timelineHost,new LinearLayout.LayoutParams(-1,0,1));
        replaceGrid(0,false);
        TextView fab=clickable("+",Color.WHITE,Color.TRANSPARENT,this::showCreationMenu,
            t("Neuen Termin erstellen","New booking"));
        fab.setTextSize(31);
        fab.setBackground(oval(BLUE));fab.setElevation(d(6));
        FrameLayout.LayoutParams fp=new FrameLayout.LayoutParams(d(56),d(56),Gravity.BOTTOM|Gravity.RIGHT);
        fp.rightMargin=d(19);fp.bottomMargin=d(22);
        outer.addView(fab,fp);
        return outer;
    }
    View qaHeader(){return headerTitle;}
    View qaGrid(){return gridView;}
    private void renderDateStrip(){
        LinearLayout staging=vertical();
        buildDateStrip(staging);
        View strip=staging.getChildAt(0);
        staging.removeView(strip);
        dateHost.removeAllViews();
        dateHost.addView(strip,new FrameLayout.LayoutParams(-1,-1));
    }
    // Calendar-to-calendar updates never replace the dialog, its inset root,
    // the header, the month controls, or the floating creation action.
    void update(JSONObject next){
        JSONObject nextModel=next.optJSONObject("timeline");
        if(nextModel==null)throw new IllegalArgumentException("Missing calendar timeline");
        String oldDate=selectedDate(),oldMode=mode();
        String oldWeek=array("week").toString();
        String before=model.toString();
        screen=next;model=nextModel;
        headerTitle.setText(t("Kalender","Calendar")+" ("+modeTitle()+")");
        monthLabel.setText(formatted(selectedDate(),"LLLL yyyy"));
        if(!oldDate.equals(selectedDate())||!oldMode.equals(mode())||!oldWeek.equals(array("week").toString()))
            renderDateStrip();
        if(!before.equals(model.toString())){
            int direction=selectedDate().compareTo(oldDate);
            replaceGrid(Integer.signum(direction),oldMode.equals(mode()));
        }
    }
    private void replaceGrid(int direction,boolean preserveScroll){
        int epoch=++generation;
        View previous=gridView;
        int scrollY=preserveScroll&&gridRenderer!=null&&gridRenderer.verticalScroll!=null
            ?gridRenderer.verticalScroll.getScrollY():0;
        int scrollX=preserveScroll&&gridRenderer!=null&&gridRenderer.horizontalScroll!=null
            ?gridRenderer.horizontalScroll.getScrollX():0;
        // Each outgoing renderer keeps its own immutable timeline snapshot.
        // Cancel interrupted transitions and retain the most recent page only.
        if(previous!=null){
            previous.animate().cancel();previous.setTranslationX(0);previous.setAlpha(1);
        }
        for(int i=timelineHost.getChildCount()-1;i>=0;i--){
            View child=timelineHost.getChildAt(i);
            if(child!=previous){child.animate().cancel();timelineHost.removeViewAt(i);}
        }
        NativeStaffV3Calendar nextRenderer=new NativeStaffV3Calendar(ctx,screen,callback,trackDialog);
        LinearLayout staging=vertical();
        nextRenderer.buildTimeline(staging);
        View incoming=staging.getChildAt(0);
        staging.removeView(incoming);
        incoming.setBackgroundColor(Color.WHITE);
        gridRenderer=nextRenderer;gridView=incoming;animatedPage=incoming;
        timelineHost.addView(incoming,new FrameLayout.LayoutParams(-1,-1));
        final View old=previous;
        incoming.getViewTreeObserver().addOnPreDrawListener(new android.view.ViewTreeObserver.OnPreDrawListener(){
            @Override public boolean onPreDraw(){
                if(incoming.getViewTreeObserver().isAlive())incoming.getViewTreeObserver().removeOnPreDrawListener(this);
                if(epoch!=generation)return true;
                nextRenderer.verticalScroll.scrollTo(0,scrollY);
                nextRenderer.horizontalScroll.scrollTo(scrollX,0);
                // Never translate the entire page: its ruler must remain fixed
                // during both panning and date transitions.
                if(old!=null&&old.getParent()==timelineHost)timelineHost.removeView(old);
                return true;
            }
        });
    }
    int scrollY(){return gridRenderer==null?0:gridRenderer.verticalScroll.getScrollY();}
    int scrollX(){return gridRenderer==null?0:gridRenderer.horizontalScroll.getScrollX();}
    void restoreScroll(int x,int y){
        if(gridView==null || gridRenderer==null)return;
        View horizontal=gridRenderer.horizontalScroll;
        ScrollView vertical=gridRenderer.verticalScroll;
        horizontal.post(()->{horizontal.scrollTo(x,0);vertical.scrollTo(0,y);});
    }
    private void buildHeader(LinearLayout page){
        LinearLayout header=horizontal();
        header.setBackgroundColor(NAVY);
        TextView menu=clickable("☰",Color.WHITE,Color.TRANSPARENT,this::showNavigation,
            t("Navigation öffnen","Open navigation"));
        header.addView(menu,lp(d(48),d(48)));
        headerTitle=text(t("Kalender","Calendar")+" ("+modeTitle()+")",15,Color.WHITE,true);
        header.addView(headerTitle,new LinearLayout.LayoutParams(0,d(48),1));
        TextView modes=clickable("▦",Color.WHITE,Color.TRANSPARENT,this::showModePicker,
            t("Kalenderansicht ändern","Change calendar view"));
        header.addView(modes,lp(d(46),d(48)));
        TextView filters=clickable("☷",Color.WHITE,Color.TRANSPARENT,this::showFilters,
            t("Filter öffnen","Open filters"));
        header.addView(filters,lp(d(46),d(48)));
        page.addView(header,lp(-1,d(48)));
    }
    private void buildDateBar(LinearLayout page){
        LinearLayout nav=horizontal();
        TextView previous=clickable("‹",INK,Color.TRANSPARENT,
            ()->fadeNavigate("day".equals(mode())?"day-prev":"week-prev",-1),
            t("Vorheriger Zeitraum","Previous period"));
        previous.setTextSize(29);
        nav.addView(previous,lp(d(57),d(52)));
        monthLabel=text(formatted(selectedDate(),"LLLL yyyy"),15,INK,false);
        monthLabel.setGravity(Gravity.CENTER);
        nav.addView(monthLabel,new LinearLayout.LayoutParams(0,d(52),1));
        TextView next=clickable("›",INK,Color.TRANSPARENT,
            ()->fadeNavigate("day".equals(mode())?"day-next":"week-next",1),
            t("Nächster Zeitraum","Next period"));
        next.setTextSize(29);
        nav.addView(next,lp(d(57),d(52)));
        page.addView(nav,lp(-1,d(52)));
    }
    private void buildDateStrip(LinearLayout page){
        SwipeStrip strip=new SwipeStrip(ctx);
        LinearLayout dates=horizontal();
        JSONArray days=array("week");
        for(int i=0;i<days.length();i++){
            String date=days.optString(i);
            LinearLayout cell=vertical();
            cell.setGravity(Gravity.CENTER);
            TextView weekday=text(formatted(date,"EE"),11,INK,false);
            weekday.setGravity(Gravity.CENTER);
            cell.addView(weekday,lp(-1,d(19)));
            boolean highlighted=("week".equals(mode())||date.equals(selectedDate()));
            TextView number=text(formatted(date,"dd"),12,highlighted?Color.WHITE:INK,highlighted);
            number.setGravity(Gravity.CENTER);
            if(highlighted)number.setBackground(oval(PINK));
            LinearLayout.LayoutParams numberParams=lp(d(33),d(33));
       …22965 tokens truncated… guard let url = urls.first else { call.resolve(["cancelled": true]); return }
            DispatchQueue.global(qos: .userInitiated).async {
                let scoped = url.startAccessingSecurityScopedResource()
                defer { if scoped { url.stopAccessingSecurityScopedResource() } }
                do {
                    let size = try url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0
                    guard size > 0, size <= 6 * 1024 * 1024 else { call.reject("File exceeds 6 MB"); return }
                    let data = try Data(contentsOf: url)
                    guard data.count <= 6 * 1024 * 1024, data.starts(with: Data("%PDF-".utf8)) else {
                        call.reject("Invalid PDF"); return
                    }
                    call.resolve(["filename": url.lastPathComponent, "base64": data.base64EncodedString()])
                } catch { call.reject("Unable to read PDF") }
            }
        }
    }
    @objc func confirmUpload(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let host = self.availableHost() else { call.reject("Confirmation unavailable"); return }
            let alert = UIAlertController(title: call.getString("title"), message: call.getString("message"), preferredStyle: .alert)
            self.confirmationCall = call
            let finish: (Bool) -> Void = { [weak self, weak alert] confirmed in
                guard let self, let alert, self.confirmationCall === call else { return }
                self.confirmationCall = nil
                self.finishModal(alert) { call.resolve(["confirmed": confirmed]) }
            }
            alert.addAction(UIAlertAction(title: call.getString("cancel"), style: .cancel) { _ in finish(false) })
            alert.addAction(UIAlertAction(title: call.getString("confirm"), style: .default) { _ in finish(true) })
            self.showModal(alert, on: host)
        }
    }
    @objc func previewPDF(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let presenter = self.availableHost(),
                  let encoded = call.getString("base64"), encoded.count <= 11000000,
                  let data = Data(base64Encoded: encoded), let document = PDFDocument(data: data) else {
                call.reject("PDF unavailable"); return
            }
            let pdf = PDFView()
            pdf.document = document
            pdf.autoScales = true
            let content = UIViewController()
            content.view = pdf
            content.navigationItem.title = call.getString("title") ?? "PDF"
            let nav = UINavigationController(rootViewController: content)
            content.navigationItem.leftBarButtonItem = UIBarButtonItem(
                systemItem: .done, primaryAction: UIAction { [weak self, weak nav] _ in
                    if let nav { self?.closePreview(nav, call: call) }
                })
            nav.modalPresentationStyle = .fullScreen
            self.previewCall = call
            self.installBackGesture(on: nav)
            self.showModal(nav, on: presenter)
        }
    }
    private func closePreview(_ controller: UIViewController, call: CAPPluginCall) {
        guard previewCall === call else { return }
        previewCall = nil
        finishModal(controller) { call.resolve() }
    }
    @objc func dismiss(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.pickerCall?.resolve(["cancelled": true]); self.pickerCall = nil
            self.confirmationCall?.resolve(["confirmed": false]); self.confirmationCall = nil
            self.previewCall?.resolve(); self.previewCall = nil
            self.state?.replace([:])
            let presenter = self.host?.presentingViewController
            self.modal = nil
            self.host = nil
            self.state = nil
            if let presenter { presenter.dismiss(animated: false) { call.resolve() } }
            else { call.resolve() }
        }
    }
}

class StaffBridgeViewController: CAPBridgeViewController {
    private var privacyCover: UIView?

    override func viewDidLoad() {
        super.viewDidLoad()
        let edge = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(customerBack(_:)))
        edge.edges = .left
        view.addGestureRecognizer(edge)
        NotificationCenter.default.addObserver(self, selector: #selector(coverBackground(_:)),
            name: UIApplication.didEnterBackgroundNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(uncoverForeground(_:)),
            name: UIApplication.willEnterForegroundNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(coverBackground(_:)),
            name: UIScene.didEnterBackgroundNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(uncoverForeground(_:)),
            name: UIScene.willEnterForegroundNotification, object: nil)
    }
    @objc private func customerBack(_ gesture: UIScreenEdgePanGestureRecognizer) {
        guard gesture.state == .ended, gesture.translation(in: view).x >= 45, presentedViewController == nil else { return }
        if view.keyboardLayoutGuide.layoutFrame.height > view.safeAreaInsets.bottom + 1 { view.endEditing(true); return }
        webView?.evaluateJavaScript("window.APlusNativeBack && window.APlusNativeBack()")
    }
    @objc private func coverBackground(_ notification: Notification) {
        guard let window = viewIfLoaded?.window, privacyCover == nil else { return }
        if let scene = notification.object as? UIScene, scene !== window.windowScene { return }
        let cover = UIView(frame: window.bounds)
        cover.backgroundColor = UIColor(red: 247/255, green: 245/255, blue: 240/255, alpha: 1)
        cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        cover.isAccessibilityElement = false
        window.addSubview(cover)
        privacyCover = cover
    }
    @objc private func uncoverForeground(_ notification: Notification) {
        if let scene = notification.object as? UIScene, scene !== viewIfLoaded?.window?.windowScene { return }
        privacyCover?.removeFromSuperview()
        privacyCover = nil
    }

#if DEBUG && targetEnvironment(simulator)
    private var syntheticQAHost: UIHostingController<StaffNativeScreen>?

    private func showSyntheticFixture() -> Bool {
        guard syntheticQAHost == nil,
              let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first else { return false }
        let file = documents.appendingPathComponent("native-staff-simulator-fixture.json")
        let ready = documents.appendingPathComponent("native-staff-simulator-ready")
        let environmentData = ProcessInfo.processInfo.environment["APLUS_NATIVE_QA_FIXTURE"]
            .flatMap { $0.count < 160000 ? Data(base64Encoded: $0) : nil }
        guard let data = (try? Data(contentsOf: file, options: .mappedIfSafe)) ?? environmentData,
              data.count < 160000,
              let fixture = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              let screen = fixture["screen"] as? [String: Any] else { return false }
        try? FileManager.default.removeItem(at: file)
        let state = StaffScreenState()
        state.calendarScreen = fixture["calendar"] as? [String: Any] ?? [:]
        if let actions = fixture["actions"] as? [String: [String: Any]] {
            state.send = { [weak state] id, _ in
                let prefix = id.split(separator: ":", maxSplits: 1).first.map { String($0) + ":*" } ?? ""
                if let next = actions[id] ?? actions[prefix] { state?.replace(next) }
            }
        }
        state.replace(screen)
        let host = UIHostingController(rootView: StaffNativeScreen(state: state))
        host.modalPresentationStyle = .fullScreen
        syntheticQAHost = host
        DispatchQueue.main.async { [weak self] in
            self?.present(host, animated: false) {
                guard host.viewIfLoaded?.window != nil, let id = fixture["qaId"] as? String else { return }
                try? id.write(to: ready, atomically: true, encoding: .utf8)
            }
        }
        return true
    }
#endif
    override open func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(NativeStaffPlugin())
        NSLog("APLUS_NATIVE_STAFF_REGISTERED bridge=%@", bridge == nil ? "missing" : "available")
    }
#if DEBUG
    override open func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
#if targetEnvironment(simulator)
        if showSyntheticFixture() { return }
#endif
        // Probe the real Capacitor JS-to-Swift bridge in iOS Simulator before
        // signing in. No tokens, account identifiers or patient data involved.
        DispatchQueue.main.asyncAfter(deadline: .now() + 7) { [weak self] in
            self?.webView?.evaluateJavaScript(
                "window.APlusNativeStaffProbeResult && window.APlusNativeStaffProbeResult.code || 'PROBE_PENDING'"
            ) { value, error in
                if let error = error {
                    NSLog("APLUS_NATIVE_STAFF_JS_BRIDGE ERROR")
                } else if let code = value as? String {
                    NSLog("APLUS_NATIVE_STAFF_JS_BRIDGE %@", code)
                } else {
                    NSLog("APLUS_NATIVE_STAFF_JS_BRIDGE UNKNOWN")
                }
            }
        }
    }
#endif
}
