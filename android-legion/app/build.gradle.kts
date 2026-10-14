plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "rf.legionsily.tablet"
    compileSdk = 34

    defaultConfig {
        minSdk = 24
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"
        buildConfigField("boolean", "USE_MODERN_ENGINE", "false")
    }

    flavorDimensions += "device"
    productFlavors {
        create("tablet") {
            dimension = "device"
            applicationId = "rf.legionsily.tablet"
            versionCode = 2
            versionName = "1.1.0"
            buildConfigField(
                "String",
                "START_URL",
                "\"https://xn----etbfnbnfni6a9h.xn--p1ai/tv/?mode=tablet\""
            )
            buildConfigField("String", "APP_KIND", "\"tablet\"")
            buildConfigField("boolean", "USE_MODERN_ENGINE", "true")
        }
        create("tv") {
            dimension = "device"
            applicationId = "rf.legionsily.tv"
            // 2.x — WebView-киоск; JS: engine=auto (modern или compat по устройству)
            minSdk = 28
            versionCode = 22
            versionName = "2.1.0"
            buildConfigField(
                "String",
                "START_URL",
                "\"https://xn----etbfnbnfni6a9h.xn--p1ai/tv/?mode=tv\""
            )
            buildConfigField("String", "APP_KIND", "\"tv\"")
            buildConfigField("boolean", "USE_MODERN_ENGINE", "true")
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
        debug {
            applicationIdSuffix = ".debug"
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    buildFeatures {
        buildConfig = true
    }

    applicationVariants.all {
        outputs.all {
            val output = this as com.android.build.gradle.internal.api.BaseVariantOutputImpl
            val flavor = productFlavors.joinToString("-") { it.name }.ifEmpty { "app" }
            output.outputFileName = "Legion-Sily-$flavor-${buildType.name}.apk"
        }
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.activity:activity-ktx:1.9.1")
    implementation("androidx.webkit:webkit:1.12.1")
}
