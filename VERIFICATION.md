# 驗證紀錄

發佈前需完成：

1. `cargo fmt --check -p ily_gfs_playerlisting`
2. `cargo test -p ily_gfs_playerlisting --no-fail-fast`
3. 前端 TypeScript `tsc --noEmit`
4. `scripts/test-frontend.ps1 -PanelRoot <Calagopus workspace>` 執行 Node schema 與 route visibility tests
5. `scripts/package.ps1`
6. Calagopus `ExtensionDistrFile` archive validation

測試不會連線實際 Wings、不會修改遊戲檔案，也不會向真實遊戲伺服器送出指令。
