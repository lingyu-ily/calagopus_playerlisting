#[test]
#[ignore = "Set PLAYERLISTING_ARCHIVE to a freshly packaged c7s.zip, then run explicitly"]
fn package_passes_calagopus_121_validation() {
    let path = std::env::var("PLAYERLISTING_ARCHIVE").expect("PLAYERLISTING_ARCHIVE");
    let mut package = shared::extensions::distr::ExtensionDistrFile::parse_from_reader(
        std::fs::File::open(path).unwrap(),
    )
    .unwrap();
    package.validate().unwrap();
    package.metadata_toml.check_panel_version(false).unwrap();
    assert_eq!(package.metadata_toml.package_name, "ily.gfs.playerlisting");
    assert_eq!(package.metadata_toml.panel_version.to_string(), ">=1.2.1");

    let backend = tempfile::tempdir().unwrap();
    let frontend = tempfile::tempdir().unwrap();
    package.extract_backend(backend.path()).unwrap();
    package.extract_frontend(frontend.path()).unwrap();
    assert!(backend.path().join("src/lib.rs").is_file());
    assert!(backend.path().join("src/routes/client.rs").is_file());
    assert!(frontend.path().join("src/index.tsx").is_file());
    assert!(frontend.path().join("src/PlayerListingPage.tsx").is_file());
    assert!(
        frontend
            .path()
            .join("public/ily_gfs_playerlisting_icon.jpg")
            .is_file()
    );
    let cargo = std::fs::read_to_string(backend.path().join("Cargo.toml")).unwrap();
    assert!(cargo.contains("version = \"1.0.2\""));
    let frontend_package: serde_json::Value = serde_json::from_str(
        &std::fs::read_to_string(frontend.path().join("package.json")).unwrap(),
    )
    .unwrap();
    assert_eq!(frontend_package["version"], "1.0.2");
}
