// Race para Android: abre a página do jogo em tela cheia.
// A página (index.html + js/) é copiada para assets/web pelo build_apk.ps1;
// o jogo em si é o mesmo da versão web, não há regra de jogo aqui.
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:webview_flutter_android/webview_flutter_android.dart';

const String gamePage = 'assets/web/index.html';
const Color skyBlue = Color(0xFF2F74C0);

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);
  runApp(const RaceApp());
}

class RaceApp extends StatelessWidget {
  const RaceApp({super.key});

  @override
  Widget build(BuildContext context) {
    return const MaterialApp(
      title: 'Race',
      debugShowCheckedModeBanner: false,
      home: GameScreen(),
    );
  }
}

class GameScreen extends StatefulWidget {
  const GameScreen({super.key});

  @override
  State<GameScreen> createState() => _GameScreenState();
}

class _GameScreenState extends State<GameScreen> {
  late final WebViewController _controller = _buildController();

  WebViewController _buildController() {
    final controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(skyBlue);
    final platform = controller.platform;
    if (platform is AndroidWebViewController) {
      // Som liberado após o toque em "Jogar"; texto fixo mesmo com fonte grande no sistema.
      platform.setMediaPlaybackRequiresUserGesture(false);
      platform.setTextZoom(100);
    }
    controller.loadFlutterAsset(gamePage);
    return controller;
  }

  @override
  Widget build(BuildContext context) {
    // SafeArea: o painel do jogo não fica embaixo do recorte da câmera.
    return Scaffold(
      backgroundColor: skyBlue,
      body: SafeArea(child: WebViewWidget(controller: _controller)),
    );
  }
}
