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
        buildConfigField(
            "String",
            "BASE_URL",
            "\"https://xn----etbfnbnfni6a9h.xn--p1ai\""
        )
        buildConfigField("String", "COACH_SLUG", "\"kasatkin\"")
    }

    flavorDimensions += "device"
    productFlavors {
        create("tablet") {
            dimension = "device"
            applicationId = "rf.legionsily.tablet"
            versionCode = 4
            versionName = "1.2.1"
            buildConfigField(
                "String",
                "START_URL",
                "\"https://xn----etbfnbnfni6a9h.xn--p1ai/tv/?mode=tablet\""
            )
            buildConfigField("String", "APP_KIND", "\"tablet\"")
            buildConfigField("boolean", "USE_MODERN_ENGINE", "true")
        }
        create("coach") {
            dimension = "device"
            applicationId = "rf.legionsily.coach"
            versionCode = 1
            versionName = "1.0.0"
            buildConfigField(
                "String",
                "START_URL",
                "\"https://xn----etbfnbnfni6a9h.xn--p1ai/coach-app/\""
            )
            buildConfigField("String", "APP_KIND", "\"coach\"")
            buildConfigField("boolean", "USE_MODERN_ENGINE", "true")
        }
        create("tv") {
            dimension = "device"
            applicationId = "rf.legionsily.tv"
            // 3.x — нативное Compose-табло (без WebView layout)
            minSdk = 28
            versionCode = 40
            versionName = "3.1.0"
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
        compose = true
    }
    composeOptions {
        kotlinCompilerExtensionVersion = "1.5.14"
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

    val composeBom = platform("androidx.compose:compose-bom:2024.06.00")
    implementation(composeBom)
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.activity:activity-compose:1.9.1")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.3")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.3")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.3")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")
    implementation("io.coil-kt:coil-compose:2.6.0")
    debugImplementation("androidx.compose.ui:ui-tooling")
}
